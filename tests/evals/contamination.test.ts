// A skill's worked examples must not reuse an eval task's figures or sentences. Every overlap between a task (prompt, input
// files, rubric questions) and its skill's files has to be disclosed in evals/contamination.yml with a one-line note,
// so a new overlap fails CI while the known ones stay visible.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkAgainstAllowlist, checkHeldoutAgainstAllowlist, distinctiveNumbers, findOverlaps, readContamination, sharedPhrases, skillTexts, words } from "../../src/evals/contamination.ts";
import { loadTasks } from "../../src/evals/outcome/tasks.ts";
import { tmp, writeSkills, writeTask } from "./helpers.ts";

const repo = join(import.meta.dirname, "..", "..");
const tasks = loadTasks(join(repo, "evals", "outcome", "tasks"));
const { watch, allow } = readContamination(join(repo, "evals", "contamination.yml"));
// Every held-out set (today only tasks-heldout5, blind set 5), found on disk so a new set is covered without editing a list. The former
// blind set 4 (the ho4- ids) is now the development set, evals/outcome/tasks, and is checked as development tasks below. The older tasks
// are retired (evals/outcome/tasks-retired): they are not gated, so they are not scanned and evals/contamination.yml no longer lists them.
const heldoutDirs = readdirSync(join(repo, "evals", "outcome")).filter((d) => /^tasks-heldout\d*$/.test(d)).sort().map((d) => join(repo, "evals", "outcome", d)).filter((d) => existsSync(d));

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
    const ids = new Set([...tasks, ...heldoutDirs.flatMap((d) => loadTasks(d))].map((t) => t.id));
    for (const id of [...Object.keys(allow), ...Object.keys(watch)]) expect(ids.has(id), `${id} is not a task`).toBe(true);
    for (const [id, entries] of Object.entries(allow)) {
      expect(new Set(entries.map((e) => e.token)).size, `${id} lists a token twice`).toBe(entries.length);
      for (const e of entries) expect(e.note.length, `${id} ${e.token}`).toBeGreaterThan(15);
    }
  });
  it("finds the figures a reviewer found by hand (so the allowlist cannot silently miss them)", () => {
    const has = (id: string, token: string) => allow[id]?.some((e) => e.token === token) ?? false;
    // Overlaps known today in the gated tasks, which the allowlist must keep listing while they exist: a number from a rubric, a number
    // from an input file and a phrase, on the development set and on blind set 5. (The retired tasks had such overlaps too, for example
    // rb-03's 40000 and fo-02's stock opener. Their entries were dropped when the tasks were retired.)
    for (const [id, token] of [["ho4-iu-02", "3.6%"], ["ho4-mta-03", "ready to send as it stands"], ["ho5-rb-02", "40000"], ["ho5-wmr-02", "2.9%"], ["ho5-iu-05", "610000"]] as const) {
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
  it("checkHeldoutAgainstAllowlist: a listed shared-wording overlap passes, but an unlisted one, a stale entry and an answer entry each fail", () => {
    const found = [{ kind: "phrase" as const, token: "open questions and a short", where: "task" as const, files: ["SKILL.md"] }];
    const note = "shared deliverable wording from the skill's description";
    // listed, found, not an answer: nothing to report
    expect(checkHeldoutAgainstAllowlist("h-1", found, { "h-1": [{ token: "open questions and a short", note }] })).toEqual({ unlisted: [], stale: [], answer: [] });
    // unlisted
    expect(checkHeldoutAgainstAllowlist("h-1", found, {}).unlisted.map((o) => o.token)).toEqual(["open questions and a short"]);
    // listed but no longer found
    expect(checkHeldoutAgainstAllowlist("h-1", [], { "h-1": [{ token: "open questions and a short", note }] }).stale).toEqual(["open questions and a short"]);
    // listed and found, but marked as an answer figure: a held-out task may never leak one
    const leak = checkHeldoutAgainstAllowlist("h-1", [{ kind: "number", token: "93.7", where: "task", files: ["SKILL.md"] }], { "h-1": [{ token: "93.7", note, answer: true }] });
    expect(leak).toEqual({ unlisted: [], stale: [], answer: ["93.7"] });
    // the dev-task check would have let that entry through, which is why held-out tasks use the stricter one
    expect(checkAgainstAllowlist("h-1", [{ kind: "number", token: "93.7", where: "task", files: ["SKILL.md"] }], { "h-1": [{ token: "93.7", note, answer: true }] })).toEqual({ unlisted: [], stale: [] });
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

// Held-out tasks were written by agents that were told not to open the skills' bodies or worked examples. The writer of blind set 5
// (tasks-heldout5; its brief is saved as BRIEF.md in that folder) was given each skill's public description, the same text a
// router sees, so its prompts and rubrics can share deliverable wording with that description. Such overlaps must be listed in
// evals/contamination.yml with a note, like the dev tasks' overlaps, and a listed token that is no longer found fails. Unlike a
// dev task, a held-out entry may never be `answer: true`: a held-out task that shows the skill part of its answer is not held out.
// (The same held for the former blind set 4, whose ho4- tasks are now the development set and are checked by the block above.)
describe.runIf(heldoutDirs.length > 0)("contamination of the held-out tasks", () => {
  for (const t of heldoutDirs.flatMap((d) => loadTasks(d))) {
    it(`${t.id}: shares no answer and nothing unlisted with skills/${t.skill}`, () => {
      const found = findOverlaps(t, join(repo, "skills", t.skill), watch[t.id] ?? []);
      const { unlisted, stale, answer } = checkHeldoutAgainstAllowlist(t.id, found, allow);
      expect(
        unlisted.map((o) => `${o.token} (${o.kind}, from the task ${o.where}) is also in ${o.files.join(", ")}`),
        `new overlap between held-out task ${t.id} and skills/${t.skill}: remove it, or list it with a note in evals/contamination.yml if it is shared wording`,
      ).toEqual([]);
      expect(stale, `listed in evals/contamination.yml for ${t.id} but no longer found: remove the entry`).toEqual([]);
      expect(answer, `${t.id} is held out, so it may not leak an answer to the skill (answer: true)`).toEqual([]);
    });
  }
});
