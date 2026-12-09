// A skill's worked examples must not reuse an eval task's figures or sentences. Every overlap between a task (prompt, input
// files, rubric questions) and its skill's files has to be disclosed in evals/contamination.yml with a one-line note,
// so a new overlap fails CI while the known ones stay visible.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkAgainstAllowlist, distinctiveNumbers, findOverlaps, readContamination, sharedPhrases, skillTexts, words } from "../../src/evals/contamination.ts";
import { loadTasks } from "../../src/evals/outcome/tasks.ts";
import { tmp, writeSkills, writeTask } from "./helpers.ts";

const repo = join(import.meta.dirname, "..", "..");
const tasks = loadTasks(join(repo, "evals", "outcome", "tasks"));
const { watch, allow } = readContamination(join(repo, "evals", "contamination.yml"));

describe("contamination of the committed tasks", () => {
  for (const t of tasks) {
    it(`${t.id}: every overlap with skills/${t.skill} is disclosed in evals/contamination.yml, and nothing listed is stale`, () => {
      const found = findOverlaps(t, join(repo, "skills", t.skill), watch[t.id] ?? []);
      const { unlisted, stale } = checkAgainstAllowlist(t.id, found, allow);
      expect(
        unlisted.map((o) => `${o.token} (${o.kind}, from the task ${o.where}) is also in ${o.files.join(", ")}`),
        `new overlap between ${t.id} and skills/${t.skill}: remove it from the skill's examples, or list it with a note in evals/contamination.yml`,
      ).toEqual([]);
      expect(stale, `listed in evals/contamination.yml for ${t.id} but no longer found: remove the entry`).toEqual([]);
    });
  }
  it("the allowlist and watch list only name tasks that exist, and every entry has a note", () => {
    const ids = new Set(tasks.map((t) => t.id));
    for (const id of [...Object.keys(allow), ...Object.keys(watch)]) expect(ids.has(id), `${id} is not a task`).toBe(true);
    for (const [id, entries] of Object.entries(allow)) {
      expect(new Set(entries.map((e) => e.token)).size, `${id} lists a token twice`).toBe(entries.length);
      for (const e of entries) expect(e.note.length, `${id} ${e.token}`).toBeGreaterThan(15);
    }
  });
  it("finds the figures a reviewer found by hand (so the allowlist cannot silently miss them)", () => {
    const has = (id: string, token: string) => allow[id]?.some((e) => e.token === token) ?? false;
    for (const [id, token] of [["iu-03", "19100"], ["iu-03", "2.5"], ["iu-03", "about 3 months"], ["iu-01", "93.7"], ["iu-01", "6.3"]] as const) {
      // wmr-01 (131, 133.93) and wmr-02 (4.4, 4.6) were found here too, until the v2.0.0 rewrite of weekly-metrics-review removed them.
      expect(has(id, token), `${id} ${token}`).toBe(true);
    }
  });
});

describe("the contamination finder", () => {
  it("distinctiveNumbers takes numbers with 3+ digits or a decimal, and ignores small integers and years", () => {
    expect(distinctiveNumbers("MRR 19,100 vs 19,800; up 133.93%; 93.7% of plan; 6.3 below; 2.5 months; 12 weeks; W51; 2026-12-06; 7 days; v1.2.3")).toEqual(["133.93%", "19100", "19800", "2.5", "6.3", "93.7%"]);
    expect(distinctiveNumbers("in 2026 and 1999, 1.5k, 3.4x")).toEqual([]);
    expect(distinctiveNumbers("")).toEqual([]);
  });
  it("words normalises case, punctuation, apostrophes and thousands commas", () => {
    expect(words("Don't round -- it's 19,100!\n**Bold** (a.b) 2.5.")).toEqual(["dont", "round", "its", "19100", "bold", "a", "b", "2.5"]);
  });
  it("sharedPhrases returns maximal runs of 5 or more shared words, and nothing for 4", () => {
    const task = "Please send the new onboarding copy to Jamie by Friday so that we can ship";
    const skill = "Example: send the new onboarding copy to Jamie by Friday, then wait.";
    expect(sharedPhrases(task, skill)).toEqual(["send the new onboarding copy to jamie by friday"]);
    expect(sharedPhrases("one two three four", "one two three four five")).toEqual([]);
    expect(sharedPhrases("a b c d e f", "x b c d e y")).toEqual([]);
    expect(sharedPhrases("a b c d e f", "x b c d e f y")).toEqual(["b c d e f"]);
    expect(sharedPhrases("a b c d e f", "x b c d e f y", 6)).toEqual([]);
    expect(sharedPhrases("", "a b c d e")).toEqual([]);
  });
  it("findOverlaps reports a planted figure, a copied sentence and a watched token, per file, and nothing for a clean skill", () => {
    const root = tmp();
    const skillsDir = writeSkills(root);
    // task input contains 4,321 and a long distinctive sentence
    writeTask(root, "alpha-skill", "t-1");
    const tdir = join(root, "tasks", "alpha-skill", "t-1");
    writeFileSync(join(tdir, "data.csv"), "note,value\nThe quarterly zebra migration finished two days early,4321\n");
    const [task] = loadTasks(join(root, "tasks"));
    const clean = findOverlaps(task!, join(skillsDir, "alpha-skill"));
    expect(clean).toEqual([]);
    const refs = join(skillsDir, "alpha-skill", "references");
    mkdirSync(refs, { recursive: true });
    writeFileSync(join(refs, "example.md"), "Example: revenue was 4,321 and the quarterly zebra migration finished two days early, which is a Secret Word.\n");
    const found = findOverlaps(task!, join(skillsDir, "alpha-skill"), ["secret word", "nothing like this"]);
    const byToken = new Map(found.map((o) => [o.token, o]));
    expect(byToken.get("4321")).toMatchObject({ kind: "number", where: "task", files: ["references/example.md"] });
    expect(byToken.get("the quarterly zebra migration finished two days early")).toMatchObject({ kind: "phrase", where: "task" });
    expect(byToken.get("secret word")).toMatchObject({ kind: "phrase", where: "watch" });
    expect(byToken.has("nothing like this")).toBe(false);
    // unlisted until it is allowlisted with a note, then stale once the skill is cleaned
    expect(checkAgainstAllowlist("t-1", found, {}).unlisted.map((o) => o.token).sort()).toEqual(["4321", "secret word", "the quarterly zebra migration finished two days early"]);
    const allowed = { "t-1": [{ token: "4321", note: "n" }, { token: "secret word", note: "n" }, { token: "the quarterly zebra migration finished two days early", note: "n" }, { token: "gone", note: "n" }] };
    expect(checkAgainstAllowlist("t-1", found, allowed)).toEqual({ unlisted: [], stale: ["gone"] });
    // a number only matches as a whole number: 14,321 and 4321.5 do not contain 4321
    writeFileSync(join(refs, "example.md"), "Totals: 14,321 and 4321.5 and 43210.\n");
    expect(findOverlaps(task!, join(skillsDir, "alpha-skill")).map((o) => o.token)).toEqual([]);
  });
  it("skillTexts walks nested folders and skips binary files", () => {
    const dir = tmp();
    mkdirSync(join(dir, "a", "b"), { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), "x");
    writeFileSync(join(dir, "a", "b", "c.md"), "y");
    writeFileSync(join(dir, "a", "bin.dat"), Buffer.from([1, 0, 2]));
    expect(skillTexts(dir).map(([n]) => n)).toEqual(["SKILL.md", join("a", "b", "c.md")]);
  });
  it("readContamination: a missing file is empty, an invalid one is an error", () => {
    const dir = tmp();
    expect(readContamination(join(dir, "none.yml"))).toEqual({ watch: {}, allow: {} });
    writeFileSync(join(dir, "bad.yml"), "version: 1\ntasks:\n  t-1:\n    - token: x\n");
    expect(() => readContamination(join(dir, "bad.yml"))).toThrow(/note/);
    writeFileSync(join(dir, "worse.yml"), "version: 1\ntasks: [");
    expect(() => readContamination(join(dir, "worse.yml"))).toThrow(/not valid YAML/);
    writeFileSync(join(dir, "ok.yml"), "version: 1\nwatch:\n  t-1: [\"x y\"]\ntasks:\n  t-1:\n    - token: x\n      note: why it is fine\n");
    expect(readContamination(join(dir, "ok.yml"))).toEqual({ watch: { "t-1": ["x y"] }, allow: { "t-1": [{ token: "x", note: "why it is fine" }] } });
  });
});

// The held-out tasks were written by an agent that never saw the skills, so they must share nothing with
// them: no distinctive figures and no five-word phrases. No allowlist applies here.
const heldoutDirs = ["tasks-heldout", "tasks-heldout2"].map((d) => join(repo, "evals", "outcome", d)).filter((d) => existsSync(d));
describe.runIf(heldoutDirs.length > 0)("contamination of the held-out tasks", () => {
  for (const t of heldoutDirs.flatMap((d) => loadTasks(d))) {
    it(`${t.id}: shares no distinctive figure or phrase with skills/${t.skill}`, () => {
      const found = findOverlaps(t, join(repo, "skills", t.skill));
      expect(found.map((o) => o.token)).toEqual([]);
    });
  }
});

