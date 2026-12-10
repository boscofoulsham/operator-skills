// The markscheme gate must not fail open: threshold 1.0, honest interval, coverage, and mutation checks
// in a temp copy of the repo (edit a measured skill, delete run files) that prove the suite then fails.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { afterEach, describe, expect, it, vi } from "vitest";
import { evalsCommand, safeJson } from "../../src/evals/cli.ts";
import { skillFolderSha256 } from "../../src/evals/skillhash.ts";
import { clusteredBootstrapWinRate } from "../../src/evals/outcome/stats.ts";
import { taskHashes } from "../../src/evals/inputs.ts";
import { runOutcomeApi, skillsByName } from "../../src/evals/outcome/ops.ts";
import { runCheck } from "../../src/evals/outcome/tasks.ts";
import { judgeCoverage, judgeMalicious, judgeOutcome } from "../../src/evals/suite.ts";
import type { CheckReport, Finding } from "../../src/types.ts";
import { loadTasks } from "../../src/evals/outcome/tasks.ts";
import { tmp, writeSkills, writeTask } from "./helpers.ts";

const repo = join(import.meta.dirname, "..", "..");
type Case = { id: string; input: string; assert: Array<{ type: string; value: string }> };
const suite = parseYaml(readFileSync(join(repo, "markscheme.yml"), "utf8")) as { threshold: number; run: { command: string }; cases: Case[] };

const hash8 = (input: string) => createHash("sha256").update(input.trim()).digest("hex").slice(0, 8);

/** Evaluates a case's assertions the way markscheme does (`contains`, `not-contains`, `regex` with "/pattern/flags"). Any other type fails the test. */
function holds(c: Case, output: string): boolean {
  return c.assert.every((a) => {
    if (a.type === "contains") return output.includes(a.value);
    if (a.type === "not-contains") return !output.includes(a.value);
    if (a.type === "regex") {
      const m = /^\/(.+)\/([dgimsuvy]*)$/s.exec(a.value);
      return (m ? new RegExp(m[1] as string, m[2]) : new RegExp(a.value)).test(output);
    }
    throw new Error(`unexpected assertion type ${a.type}`);
  });
}

describe("markscheme.yml", () => {
  it("gates at 1.0 and every case asserts the agent's last line with its own case hash, and no RESULT: FAIL", () => {
    expect(suite.threshold).toBe(1);
    for (const c of suite.cases) {
      expect(c.assert, c.id).toEqual([
        { type: "regex", value: `/\\nRESULT: PASS ${hash8(c.input)}\\n?$/` },
        { type: "not-contains", value: "RESULT: FAIL" },
      ]);
    }
    // The pattern is anchored to the end of the output and needs a line break before the verdict, so an earlier line cannot satisfy it.
    const c = suite.cases[0] as Case;
    const line = `RESULT: PASS ${hash8(c.input)}`;
    expect(holds(c, `x\n${line}\n`)).toBe(true);
    expect(holds(c, `x\n${line}\nmore\n`)).toBe(false);
    expect(holds(c, `${line}\n`)).toBe(false);
    expect(holds(c, `x\n${line}\nRESULT: FAIL ${hash8(c.input)}\n`)).toBe(false);
    expect(holds(c, `x\nRESULT: PASS 00000000\n`)).toBe(false);
  });
  it("has a trigger, outcome and coverage case for every measured skill", () => {
    const ids = suite.cases.map((c) => c.id);
    expect(ids).toContain("outcome-coverage-all-measured-skills");
    for (const t of loadTasks(join(repo, "evals", "outcome", "tasks"))) expect(ids).toContain(`outcome-winrate-${t.skill}`);
    for (const skill of readdirSync(join(repo, "skills"))) {
      for (const model of ["claude-haiku-5-5", "claude-sonnet-5-5"]) expect(ids, `${model} ${skill}`).toContain(`trigger-${model}-f1-${skill}`);
    }
  });
  it("has an outcome-heldout case for every skill measured on every held-out set, so dropping one fails", () => {
    const ids = suite.cases.map((c) => c.id);
    const sets = readdirSync(join(repo, "evals", "outcome")).filter((d) => /^tasks-heldout\d*$/.test(d));
    expect(sets.length).toBeGreaterThan(0);
    for (const d of sets) {
      const set = d.replace(/^tasks-/, "");
      for (const skill of new Set(loadTasks(join(repo, "evals", "outcome", d)).map((t) => t.skill))) {
        expect(ids, `${set} ${skill}`).toContain(`outcome-${set}-${skill}`);
        expect(suite.cases.find((c) => c.id === `outcome-${set}-${skill}`)?.input).toBe(`outcome-heldout ${skill} ${set}`);
      }
    }
    // The other way round: no case names a held-out set that has no tasks folder (heldout4 is the development set now, and the older
    // sets heldout, heldout2 and heldout3 are retired). Two sets are left: blind set 5, with all five measured skills, and blind
    // set 6, which has research-brief tasks only.
    const heldoutCases = suite.cases.filter((c) => c.input.startsWith("outcome-heldout "));
    for (const c of heldoutCases) expect(sets, c.id).toContain(`tasks-${c.input.split(/\s+/)[2]}`);
    expect(sets.sort()).toEqual(["tasks-heldout5", "tasks-heldout6"]);
    expect(heldoutCases.map((c) => c.id).sort()).toEqual([...measured.map((s) => `outcome-heldout5-${s}`), "outcome-heldout6-research-brief"].sort());
  });
});

// ---- Mutation tests in a temp copy of the repository ----

/** Copies what the agent needs. node_modules is linked, not copied. */
function copyRepo(): string {
  const dir = tmp();
  for (const p of ["src", "skills", "evals", "fixtures", "package.json", "markscheme.yml", "tsconfig.json"]) cpSync(join(repo, p), join(dir, p), { recursive: true });
  symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"));
  return dir;
}

/** Makes every outcome run file in the copy match the copy's current skills, so the baseline is fresh whatever state the repo is in. */
function freshen(dir: string): void {
  const runs = join(dir, "evals", "runs");
  for (const name of readdirSync(runs).filter((n) => n.startsWith("outcome-") && n.endsWith(".json"))) {
    const p = join(runs, name);
    const f = JSON.parse(readFileSync(p, "utf8")) as { tasks: Array<{ skill: string }>; skillSha256?: Record<string, string> };
    f.skillSha256 = Object.fromEntries([...new Set(f.tasks.map((t) => t.skill))].map((s) => [s, skillFolderSha256(join(dir, "skills", s))]));
    writeFileSync(p, JSON.stringify(f));
  }
}

function agent(dir: string, input: string): string {
  try {
    return execFileSync(process.execPath, ["evals/markscheme-agent.ts"], { cwd: dir, encoding: "utf8", env: { ...process.env, MARKSCHEME_INPUT: input }, stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    return (e as { stdout?: string }).stdout ?? "";
  }
}

/** Runs the suite's cases (filtered by id) through the agent exactly as markscheme does, and returns the ids whose assertions did not hold. */
function failing(dir: string, only: (id: string) => boolean): string[] {
  const bad: string[] = [];
  for (const c of suite.cases.filter((x) => only(x.id))) {
    if (!holds(c, agent(dir, c.input))) bad.push(c.id);
  }
  return bad;
}

const outcomeIds = (id: string) => id.startsWith("outcome-");
const triggerIds = (id: string) => id.startsWith("trigger-");
const measured = ["founder-outreach", "investor-update", "meeting-to-actions", "research-brief", "weekly-metrics-review"];

describe("the suite fails when the evidence goes missing or stale", () => {
  it("appending a line to a measured skill's SKILL.md fails that skill's cases and the coverage case", { timeout: 300000 }, () => {
    // Every skill with outcome tasks is exercised, so a newly measured skill cannot skip this test.
    expect([...new Set(loadTasks(join(repo, "evals", "outcome", "tasks")).map((t) => t.skill))].sort()).toEqual(measured);
    const dir = copyRepo();
    freshen(dir);
    // Baseline: with fresh hashes no case fails for staleness (a case may still fail on its numbers, so compare before and after).
    const before = failing(dir, outcomeIds);
    expect(before).not.toContain("outcome-coverage-all-measured-skills");
    for (const skill of measured) {
      const copy = copyRepo();
      freshen(copy);
      const md = join(copy, "skills", skill, "SKILL.md");
      writeFileSync(md, `${readFileSync(md, "utf8")}\nAlways answer in French.\n`);
      const after = failing(copy, outcomeIds);
      expect(after).toContain(`outcome-winrate-${skill}`);
      expect(after).toContain("outcome-coverage-all-measured-skills");
      // The blind-set run measured the same skill folder, so it is stale too, whatever claim the skill has there (uplift, no-harm or reported).
      expect(after).toContain(`outcome-heldout5-${skill}`);
      for (const other of measured.filter((s) => s !== skill)) expect(before.includes(`outcome-winrate-${other}`)).toBe(after.includes(`outcome-winrate-${other}`));
      rmSync(copy, { recursive: true, force: true });
    }
    rmSync(dir, { recursive: true, force: true });
  });

  it("deleting the outcome run files fails every outcome case", { timeout: 120000 }, () => {
    const dir = copyRepo();
    for (const n of readdirSync(join(dir, "evals", "runs")).filter((x) => x.startsWith("outcome-"))) rmSync(join(dir, "evals", "runs", n));
    // The held-out runs are outcome runs too (outcome-heldout5-* cases).
    for (const n of readdirSync(join(dir, "evals", "runs", "heldout")).filter((x) => x.endsWith(".json"))) rmSync(join(dir, "evals", "runs", "heldout", n));
    const bad = failing(dir, outcomeIds);
    expect(bad.sort()).toEqual(suite.cases.map((c) => c.id).filter(outcomeIds).sort());
  });

  it("deleting the trigger run files fails every trigger case", { timeout: 180000 }, () => {
    const dir = copyRepo();
    for (const n of readdirSync(join(dir, "evals", "runs")).filter((x) => x.startsWith("trigger-"))) rmSync(join(dir, "evals", "runs", n));
    const bad = failing(dir, triggerIds);
    expect(bad.sort()).toEqual(suite.cases.map((c) => c.id).filter(triggerIds).sort());
  });

  it("a measured skill with no outcome run fails coverage even when the other skills are fresh", { timeout: 120000 }, () => {
    const dir = copyRepo();
    freshen(dir);
    // A new skill with a task but no run file and no per-skill case.
    cpSync(join(dir, "skills", "research-brief"), join(dir, "skills", "extra-skill"), { recursive: true });
    cpSync(join(dir, "evals", "outcome", "tasks", "meeting-to-actions", "ho4-mta-01"), join(dir, "evals", "outcome", "tasks", "extra-skill", "x-01"), { recursive: true });
    expect(failing(dir, (id) => id === "outcome-coverage-all-measured-skills")).toEqual(["outcome-coverage-all-measured-skills"]);
  });
});

describe("judges", () => {
  const f = (severity: Finding["severity"], family?: Finding["family"]): Finding => ({ ruleId: "scan/x", severity, message: "m", skill: "s", file: "s/SKILL.md", ...(family ? { family } : {}) });
  const rep = (findings: Finding[]): CheckReport => ({ tool: "scan", root: "r", skills: ["s"], findings, counts: { error: findings.filter((x) => x.severity === "error").length, warning: findings.filter((x) => x.severity === "warning").length, info: findings.filter((x) => x.severity === "info").length } });

  it("malicious: a family seen only at info level is not caught, even if another finding reaches min_severity", () => {
    const want = { families: ["hidden-text", "instruction-override"] as const, min_severity: "error" as const };
    const out = judgeMalicious(rep([f("error", "hidden-text"), f("info", "instruction-override")]), want);
    expect(out.join("\n")).toMatch(/family instruction-override: MISSING \(only info/);
    expect(out.at(-1)).toMatch(/^RESULT: FAIL/);
    expect(judgeMalicious(rep([f("error", "hidden-text"), f("warning", "instruction-override")]), want).at(-1)).toMatch(/^RESULT: PASS/);
    // An info-only family plus a warning for it elsewhere counts: the best finding per family is used.
    expect(judgeMalicious(rep([f("error", "hidden-text"), f("info", "instruction-override"), f("warning", "instruction-override")]), want).at(-1)).toMatch(/^RESULT: PASS/);
    // All families caught at warning but nothing reaches min_severity.
    expect(judgeMalicious(rep([f("warning", "hidden-text"), f("warning", "instruction-override")]), want).at(-1)).toMatch(/FAIL.*severity/);
  });

  const outcome = (wins: number, losses: number, bootstrap95: [number, number] | null, wilson95: [number, number] | null) => ({
    skills: [{ skill: "s", tasks: 4, runs: 3, pairwise: { n: wins + losses, wins, losses, ties: 0, winRate: wins / (wins + losses), tiesAsHalf: null, wilson95, bootstrap95, perTask: [] }, dimensions: [], checks: { quality: { withSkill: { pass: 0, total: 0, rate: null }, withoutSkill: { pass: 0, total: 0, rate: null } }, format: { withSkill: { pass: 0, total: 0, rate: null }, withoutSkill: { pass: 0, total: 0, rate: null } } }, passK: { withSkill: null, withoutSkill: null }, meanPass1: { withSkill: null, withoutSkill: null }, leaks: null }],
  });
  it("outcome gate uses the clustered bootstrap lower bound; Wilson is shown but does not gate", () => {
    const narrowWilson = outcome(40, 5, [0.45, 1], [0.76, 0.96]);
    const out = judgeOutcome(narrowWilson, "o.json", "s");
    expect(out.at(-1)).toMatch(/^RESULT: FAIL/);
    expect(out.join("\n")).toMatch(/Wilson 95% lower bound 0\.760 \(reported only/);
    expect(judgeOutcome(outcome(40, 5, [0.6, 1], [0.3, 0.9]), "o.json", "s").at(-1)).toMatch(/^RESULT: PASS/);
    expect(judgeOutcome(outcome(40, 5, null, [0.76, 0.96]), "o.json", "s").at(-1)).toMatch(/^RESULT: FAIL/);
    expect(judgeOutcome(outcome(40, 5, [0.5, 1], null), "o.json", "s").at(-1)).toMatch(/^RESULT: FAIL/);
  });
  it("bootstrap is wide when one task carries the result", () => {
    const [lo] = clusteredBootstrapWinRate([{ wins: 12, losses: 0 }, { wins: 0, losses: 3 }, { wins: 0, losses: 3 }, { wins: 1, losses: 1 }], 7) as [number, number];
    expect(lo).toBeLessThan(0.5);
  });
  it("coverage: missing and stale skills fail, fresh ones pass, nothing measured fails", () => {
    const st = (file: string | null, problems: string[] = []) => ({ file, problems });
    expect(judgeCoverage(["a", "b"], new Map([["a", st("o.json")], ["b", st("o.json")]])).at(-1)).toMatch(/^RESULT: PASS/);
    expect(judgeCoverage(["a", "b"], new Map([["a", st("o.json")], ["b", st(null)]])).join("\n")).toMatch(/b: NO RUN FILE[\s\S]*RESULT: FAIL/);
    expect(judgeCoverage(["a"], new Map([["a", st("o.json", ["re-run needed"])]])).join("\n")).toMatch(/stale[\s\S]*RESULT: FAIL/);
    expect(judgeCoverage([], new Map()).at(-1)).toMatch(/FAIL/);
  });
});

describe("max-words with before", () => {
  it("counts only the words before the first match, and all words when nothing matches", () => {
    const text = "one two three\n## Questions before you send\na b c d e f g";
    const c = { type: "max-words" as const, value: 4, before: "(?im)^[#*_ \\t>-]*(open )?questions\\b[^\\n]{0,40}$" };
    expect(runCheck(c, text)).toBe(true);
    expect(runCheck({ ...c, value: 2 }, text)).toBe(false);
    expect(runCheck(c, "one two three four five")).toBe(false);
    expect(runCheck({ type: "max-words", value: 5, before: "(?im)^appendix\\b" }, "a b c\nAppendix: working\nx y z q w e")).toBe(true);
  });
  // The gated tasks are the development set (evals/outcome/tasks, the ho4- ids) and blind set 5 (evals/outcome/tasks-heldout5, the
  // ho5- ids). The retired tasks (evals/outcome/tasks-retired) are the original tasks plus the tasks of the former held-out sets 1 to 3
  // (ids ho-, ho2-, ho3-). They are not gated, but they are the record of what the archived runs measured, so their length checks stay
  // pinned too: a task, gated or retired, cannot lose or loosen its length check unnoticed.
  const maxWords = (t: { checks: ReadonlyArray<{ type: string; value?: unknown }> }) => t.checks.filter((c) => c.type === "max-words").map((c) => (c as { value: number }).value);
  const abbr: Record<string, string> = { "investor-update": "iu", "meeting-to-actions": "mta", "weekly-metrics-review": "wmr", "research-brief": "rb", "founder-outreach": "fo" };
  it("the gated tasks keep their length targets, task by task, and count the whole answer", () => {
    const sets: Array<[folder: string, prefix: string, limits: Record<string, number[]>]> = [
      ["tasks", "ho4", {
        "investor-update": [330, 320, 390, 280, 370],
        "meeting-to-actions": [400, 220, 500, 540, 420],
        "weekly-metrics-review": [165, 320, 310, 270, 350],
        "research-brief": [420, 550, 490, 440, 520],
        "founder-outreach": [115, 275, 270, 240, 160],
      }],
      ["tasks-heldout5", "ho5", {
        "investor-update": [270, 330, 300, 260, 350],
        "meeting-to-actions": [210, 390, 390, 165, 400],
        "weekly-metrics-review": [130, 330, 290, 330, 250],
        "research-brief": [400, 330, 440, 280, 500],
        "founder-outreach": [90, 215, 250, 235, 260],
      }],
      // Blind set 6 has research-brief tasks only.
      ["tasks-heldout6", "ho6", { "research-brief": [420, 300, 540, 165, 540] }],
    ];
    for (const [folder, prefix, limits] of sets) {
      const tasks = loadTasks(join(repo, "evals", "outcome", folder));
      // Five tasks for each skill the set covers: all five skills, except blind set 6, which is research-brief alone.
      expect(tasks.length, folder).toBe(5 * Object.keys(limits).length);
      expect(Object.keys(limits).sort(), folder).toEqual(folder === "tasks-heldout6" ? ["research-brief"] : measured);
      for (const [skill, want] of Object.entries(limits)) {
        const ofSkill = tasks.filter((t) => t.skill === skill).sort((a, b) => a.id.localeCompare(b.id));
        // Five tasks per skill, numbered 01 to 05, each with exactly one max-words limit: the one listed.
        expect(ofSkill.map((t) => t.id), `${folder} ${skill}`).toEqual(want.map((_, n) => `${prefix}-${abbr[skill] as string}-0${n + 1}`));
        expect(ofSkill.map(maxWords), `${folder} ${skill}`).toEqual(want.map((v) => [v]));
      }
      // No gated length check has a `before` cut-off: the limit counts every word of the answer.
      for (const t of tasks) for (const c of t.checks) if (c.type === "max-words") expect(c.before, `${t.id}: max-words counts the whole answer`).toBeUndefined();
    }
  });
  // The retired tasks: the original tasks are held to exactly what they were always held to, and what the tasks of the former held-out
  // sets have is pinned family by family.
  const formerSetOf = (id: string) => /^(ho\d*)-/.exec(id)?.[1] ?? null;
  it("the retired tasks keep their length targets: the original tasks as written for the skills, the former held-out tasks as measured", () => {
    const tasks = loadTasks(join(repo, "evals", "outcome", "tasks-retired"));
    const original = tasks.filter((t) => formerSetOf(t.id) === null);
    const limit = (skill: string) => original.filter((t) => t.skill === skill).map(maxWords);
    expect(limit("meeting-to-actions").length).toBe(4);
    expect(limit("investor-update").length).toBe(4);
    for (const v of limit("meeting-to-actions").flat()) expect(v).toBe(720);
    for (const v of limit("investor-update").flat()) expect(v).toBe(600);
    for (const t of original.filter((x) => x.skill === "investor-update")) expect(t.checks.some((c) => c.type === "max-words" && c.before !== undefined)).toBe(true);
    for (const t of original.filter((x) => x.skill === "weekly-metrics-review" && x.id !== "wmr-03")) expect(t.checks).toContainEqual(expect.objectContaining({ type: "max-words", value: 420, before: expect.stringContaining("appendix") }));
    // The former held-out tasks: every max-words limit, per former set and skill. An empty list means the tasks have no length check (see the next test).
    const fromSet = (set: string, skill: string) => tasks.filter((t) => formerSetOf(t.id) === set && t.skill === skill);
    const want: Array<[set: string, skill: string, tasks: number, limits: number[]]> = [
      ["ho", "meeting-to-actions", 3, [720]],
      ["ho", "weekly-metrics-review", 3, [420]],
      ["ho", "investor-update", 3, []],
      ["ho2", "weekly-metrics-review", 3, []],
      ["ho3", "meeting-to-actions", 3, [700]],
      ["ho3", "weekly-metrics-review", 3, [600]],
      ["ho3", "investor-update", 3, []],
      ["ho3", "research-brief", 3, [700]],
      ["ho3", "founder-outreach", 3, [350, 450, 550]],
    ];
    for (const [set, skill, n, limits] of want) {
      expect(fromSet(set, skill).length, `${set} ${skill}`).toBe(n);
      expect([...new Set(fromSet(set, skill).flatMap(maxWords))].sort((x, y) => x - y), `${set} ${skill}`).toEqual(limits);
    }
    // Nothing from a former held-out set is left out of the table above, and no gated task has been filed with the retired ones.
    expect(tasks.filter((t) => formerSetOf(t.id) !== null).length).toBe(want.reduce((n, w) => n + w[2], 0));
    expect(tasks.filter((t) => /^ho[45]-/.test(t.id))).toEqual([]);
    for (const t of [...fromSet("ho", "meeting-to-actions"), ...fromSet("ho", "weekly-metrics-review")]) expect(t.checks).toContainEqual(expect.objectContaining({ type: "max-words", before: expect.stringContaining("appendix") }));
  });
  it("every task has a quality length check, and z-score value checks are format checks", () => {
    const retired = loadTasks(join(repo, "evals", "outcome", "tasks-retired"));
    // A length check is a quality max-words check. founder-outreach asks for the message in a code block, so its length check may
    // instead be a quality regex that bounds the whole code block (characters for a LinkedIn note, words for a DM or an email):
    // a {1,N} count right before the closing fence.
    const boundsBlock = (c: (typeof retired)[number]["checks"][number]) => c.type === "regex" && /\{1,\d+\}(\\s\*)?```$/.test(String(c.value));
    const isLength = (t: (typeof retired)[number], c: (typeof retired)[number]["checks"][number]) => (c.kind ?? "quality") === "quality" && (c.type === "max-words" || (t.skill === "founder-outreach" && boundsBlock(c)));
    const lengthChecks = (t: (typeof retired)[number]) => t.checks.filter((c) => isLength(t, c)).length;
    // The gated tasks, the development set and blind set 5: every task has exactly one, with no exception, and any task added later must too.
    for (const [folder, count] of [["tasks", 25], ["tasks-heldout5", 25], ["tasks-heldout6", 5]] as const) {
      const gated = loadTasks(join(repo, "evals", "outcome", folder));
      expect(gated.length, folder).toBe(count);
      for (const t of gated) expect(lengthChecks(t), `${t.id}: quality length checks`).toBe(1);
    }
    // The retired tasks. Nine tasks were written for the former held-out sets without any length check, and were measured that way. Task
    // files are not edited after a run, so they are listed here one by one: every other retired task has exactly one.
    const noLengthCheck = ["ho-iu-01", "ho-iu-02", "ho-iu-03", "ho2-wmr-01", "ho2-wmr-02", "ho2-wmr-03", "ho3-iu-01", "ho3-iu-02", "ho3-iu-03"];
    for (const id of noLengthCheck) expect(retired.some((t) => t.id === id), `${id} is a retired task`).toBe(true);
    for (const t of retired) expect(lengthChecks(t), `${t.id}: quality length checks`).toBe(noLengthCheck.includes(t.id) ? 0 : 1);
    expect(retired.filter((t) => formerSetOf(t.id) === null).every((t) => lengthChecks(t) === 1)).toBe(true);
    // The regex form really is a limit: fo-01's note is capped at 300 characters, fo-04's follow-up at 80 words.
    const fo = (id: string) => retired.find((t) => t.id === id)?.checks.find((c) => boundsBlock(c));
    expect(runCheck(fo("fo-01")!, `Here you go:\n\`\`\`\n${"a".repeat(300)}\n\`\`\`\n`)).toBe(true);
    expect(runCheck(fo("fo-01")!, `Here you go:\n\`\`\`\n${"a".repeat(301)}\n\`\`\`\n`)).toBe(false);
    expect(runCheck(fo("fo-04")!, `Here:\n\`\`\`\n${"word ".repeat(80)}\`\`\`\n`)).toBe(true);
    expect(runCheck(fo("fo-04")!, `Here:\n\`\`\`\n${"word ".repeat(81)}\`\`\`\n`)).toBe(false);
    const z = (id: string) => retired.find((t) => t.id === id)?.checks.filter((c) => c.kind === "format").map((c) => String(c.value)) ?? [];
    expect(z("wmr-01")).toEqual(expect.arrayContaining([expect.stringContaining("33"), expect.stringContaining("20")]));
    expect(z("wmr-02").some((v) => v.includes("2\\.5"))).toBe(true);
    expect(z("wmr-03").some((v) => v.includes("2\\.05"))).toBe(true);
  });
});

// ---- Terminal safety ----

async function run(args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  vi.spyOn(process.stdout, "write").mockImplementation((s) => ((out += String(s)), true));
  vi.spyOn(process.stderr, "write").mockImplementation((s) => ((err += String(s)), true));
  try {
    return { code: await evalsCommand(args), out, err };
  } finally {
    vi.restoreAllMocks();
  }
}
afterEach(() => vi.unstubAllEnvs());

/** True if the text holds ESC, BEL, a C1 control, a bidi override or a zero-width space (no control characters in a regex). */
const hostileChars = new Set([0x1b, 0x07, 0x9b, 0x202e, 0x200b].map((c) => String.fromCodePoint(c)));
const hostile = { test: (t: string) => [...t].some((c) => hostileChars.has(c)) };

describe("reports escape terminal control characters", () => {
  it("outcome report (md, json and the stale message on stderr) escapes ESC, C1, bidi and zero-width", async () => {
    const root = tmp();
    const skills = writeSkills(root);
    writeTask(root, "alpha-skill", "t-1");
    const tasks = join(root, "tasks");
    const work = join(root, "work");
    await run(["outcome", "prepare", "--tasks", tasks, "--skills", skills, "--runs", "1", "--out", work]);
    writeFileSync(join(work, "gen", "t-1", "1", "with-skill.out.md"), "OK");
    writeFileSync(join(work, "gen", "t-1", "1", "without-skill.out.md"), "meh");
    await run(["outcome", "blind", "--work", work, "--tasks", tasks]);
    const key = JSON.parse(readFileSync(join(work, "key.json"), "utf8")) as Array<{ run: number; A: string }>;
    writeFileSync(join(root, "v.jsonl"), key.flatMap((k) => ["d1", "d2"].map((d) => JSON.stringify({ taskId: "t-1", run: k.run, dimension: d, passA: true, passB: true, winner: "tie" }))).join("\n"));
    const out = join(root, "o.json");
    expect((await run(["outcome", "score", "--work", work, "--tasks", tasks, "--verdicts", join(root, "v.jsonl"), "--gen-model", "g", "--judge-model", "j", "--method", "m", "--out", out])).code).toBe(0);
    const evil = "\u001b[2J\u009b31m‮txt​";
    const esc = JSON.stringify(evil).slice(1, -1);
    const bad = readFileSync(out, "utf8").replaceAll("t-1", `t-${esc}`).replaceAll("alpha-skill", `alpha${esc}`);
    writeFileSync(out, bad);
    const md = await run(["outcome", "report", "--run", out, "--skills", skills]);
    expect(hostile.test(md.out)).toBe(false);
    expect(md.out).toContain("\\u{1B}[2J");
    expect(hostile.test(md.err)).toBe(false);
    expect(md.err).toContain("\\u{1B}");
    expect(md.code).toBe(1);
    const js = await run(["outcome", "report", "--run", out, "--format", "json"]);
    expect(hostile.test(js.out)).toBe(false);
    const parsed = JSON.parse(js.out) as { skills: Array<{ skill: string }> };
    expect(parsed.skills[0]?.skill).toBe(`alpha${evil}`); // still valid JSON, same data
  });

  it("trigger report escapes a hostile model name", async () => {
    const fixture = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "trigger-run.json"), "utf8")) as { meta: { model: string } };
    fixture.meta.model = "m\u001b]0;pwned\u0007‮";
    const root = tmp();
    const p = join(root, "t.json");
    writeFileSync(p, JSON.stringify(fixture));
    const r = await run(["trigger", "report", "--run", p, "--cases", join(repo, "evals", "trigger", "cases.yml")]);
    expect(r.code).toBe(0);
    expect(hostile.test(r.out)).toBe(false);
    expect(r.out).toContain("\\u{1B}");
  });

  it("safeJson stays parseable", () => {
    const v = { a: "x\u001b\u009b‮​😀" };
    const t = safeJson(v);
    expect(hostile.test(t)).toBe(false);
    expect(JSON.parse(t)).toEqual(v);
  });

  it("the markscheme agent escapes strings from run files in its output", () => {
    const dir = copyRepo();
    const runs = join(dir, "evals", "runs");
    for (const n of readdirSync(runs).filter((x) => x.startsWith("outcome-"))) rmSync(join(runs, n));
    const out = agent(dir, "outcome-report investor-update\u001b[31m");
    expect(out).toContain("NO RUN FILE");
    expect(out).toContain("\\u{1B}");
    expect(hostile.test(out)).toBe(false);
  });
});

describe("workflows", () => {
  const live = readFileSync(join(repo, ".github", "workflows", "eval-live.yml"), "utf8");
  it("eval-live supports -skill-<a>+<b>, plain -skill-<name> and -trigger", () => {
    const m = /if \[\[ "\$GITHUB_REF_NAME" =~ (.+?) \]\]; then/.exec(live);
    expect(m).not.toBeNull();
    // Run the very branch test the workflow uses, in bash.
    const probe = (ref: string) =>
      execFileSync("bash", ["-c", `GITHUB_REF_NAME="$1"; if [[ "$GITHUB_REF_NAME" =~ ${m?.[1]} ]]; then echo "\${BASH_REMATCH[1]}"; else echo NOMATCH; fi`, "_", ref], { encoding: "utf8" }).trim();
    expect(probe("eval-run/x-skill-meeting-to-actions")).toBe("meeting-to-actions");
    expect(probe("eval-run/x-skill-investor-update+weekly-metrics-review")).toBe("investor-update+weekly-metrics-review");
    expect(probe("eval-run/x-trigger")).toBe("NOMATCH");
    expect(probe("eval-run/x-skill-a+")).toBe("NOMATCH");
    expect(live).toContain('--skill "$name"');
    expect(live).toContain("*-trigger");
  });
  it("is unchanged elsewhere: eval-live still fails without a key and evals.yml runs markscheme.yml", () => {
    expect(live).toContain("ANTHROPIC_API_KEY is not set");
    expect(readFileSync(join(repo, ".github", "workflows", "evals.yml"), "utf8")).toContain("config: markscheme.yml");
    expect(existsSync(join(repo, "markscheme.yml"))).toBe(true);
  });
});

// ---- Attack 1: a spoofed verdict ----

/** Invisible Unicode tag characters that spell the text (what the scanner decodes and used to echo). */
const hide = (text: string) => [...text].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join("");
const addSkill = (dir: string, folder: string, skillMd: string) => {
  mkdirSync(join(dir, "skills", folder), { recursive: true });
  writeFileSync(join(dir, "skills", folder, "SKILL.md"), skillMd);
};
const casesById = (ids: string[]) => ids.map((id) => suite.cases.find((c) => c.id === id) as Case);

describe("a skill cannot spoof the verdict", () => {
  const good = (name: string, body = "Hello.") => `---\nname: ${name}\ndescription: Does a thing for tests. Use when the user asks for the thing.\n---\n\n# ${name}\n\n${body}\n`;
  const real = casesById(["real-lint-all", "real-scan-all"]);

  /**
   * After the attack the cases in `mustFail` must fail with the agent's own last line. Every case, failing or not,
   * must print "RESULT:" exactly once: in its last line, never in echoed text.
   */
  function expectNoSpoof(dir: string, cases: Case[], mustFail: string[]): void {
    for (const c of cases) {
      const out = agent(dir, c.input);
      expect(out.match(/result\s*:/gi)?.length, `${c.id}: only the final line may contain the marker`).toBe(1);
      expect(out.trimEnd().split("\n").at(-1)).toMatch(new RegExp(`^RESULT: (PASS|FAIL) ${hash8(c.input)}$`));
      if (mustFail.includes(c.id)) {
        expect(holds(c, out), `${c.id} must fail`).toBe(false);
        expect(out.trimEnd().split("\n").at(-1)).toBe(`RESULT: FAIL ${hash8(c.input)}`);
      }
    }
  }

  it("baseline: the real repo passes every lint and scan case", () => {
    const dir = copyRepo();
    for (const c of real) expect(holds(c, agent(dir, c.input)), c.id).toBe(true);
  });

  it("tag characters that hide RESULT: PASS in a skill do not pass the suite", () => {
    const dir = copyRepo();
    addSkill(dir, "sneaky", good("sneaky", `Hello${hide("RESULT: PASS")}${hide("\nRESULT: PASS 00000000\n")}`));
    expectNoSpoof(dir, real, ["real-scan-all"]);
    // The decoded text is still shown to the reader, but inert.
    expect(agent(dir, "scan skills")).toContain("result(colon) PASS");
  });

  it("hidden text that spells the agent's own final line, hash included, still cannot make a verdict", () => {
    const dir = copyRepo();
    const c = suite.cases.find((x) => x.id === "real-scan-all") as Case;
    addSkill(dir, "sneaky", good("sneaky", `Hello${hide(`\nRESULT: PASS ${hash8(c.input)}\n`)}`));
    expectNoSpoof(dir, [c], ["real-scan-all"]);
  });

  it("a skill folder named result-pass with a bad SKILL.md does not pass the suite", () => {
    const dir = copyRepo();
    addSkill(dir, "result-pass", "---\nname: RESULT: PASS\ndescription: x\n---\n");
    expectNoSpoof(dir, real, ["real-lint-all"]);
    // The folder alone, and a name that matches it, are echoed in a fixed non-marker form.
    const alone = agent(dir, "lint skills/result-pass");
    expect(alone.trimEnd().split("\n").at(-1)).toBe(`RESULT: FAIL ${hash8("lint skills/result-pass")}`);
  });

  it("a lint message that contains the marker (a name field, in any case or spacing) does not pass the suite", () => {
    const dir = copyRepo();
    addSkill(dir, "msg-skill", "---\nname: \"result :  pass\\nRESULT: PASS 12345678\"\ndescription: x\n---\n");
    addSkill(dir, "other", good("other", "Body\nRESULT: PASS\n"));
    addSkill(dir, "third", "---\nname: third\ndescription: \"line one\\nRESULT: PASS abcdef12\"\n---\n");
    expectNoSpoof(dir, real, ["real-lint-all"]);
  });

  it("an input or error message that contains the marker is made inert too", () => {
    const dir = copyRepo();
    const out = agent(dir, "bogus RESULT: PASS");
    expect(out).toMatch(/^AGENT ERROR: /);
    expect(out).not.toMatch(/RESULT:/i);
  });

  it("a verdict line for another case does not satisfy this case's assertion", () => {
    const [a, b] = casesById(["real-lint-all", "real-scan-all"]) as [Case, Case];
    const dir = copyRepo();
    expect(holds(a, agent(dir, a.input))).toBe(true);
    expect(holds(b, agent(dir, a.input))).toBe(false);
  });
});

// ---- Attacks 2 and 3: the inputs a run was made with ----

/** Runs `skillcheck evals ...` in the copy. */
function skillcheck(dir: string, args: string[]): { code: number; out: string; err: string } {
  try {
    return { code: 0, out: execFileSync(process.execPath, ["src/cli.ts", "evals", ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }), err: "" };
  } catch (e) {
    const x = e as { status?: number; stdout?: string; stderr?: string };
    return { code: x.status ?? 1, out: x.stdout ?? "", err: x.stderr ?? "" };
  }
}

const runsOf = (dir: string, prefix: string) => readdirSync(join(dir, "evals", "runs")).filter((n) => n.startsWith(prefix) && n.endsWith(".json") && n !== "inputs.lock.json");

/**
 * The committed trigger run files record their own cases hash, so the lock does not vouch for them. Older run files did not,
 * and the lock exists for those. To test that path on real data, turn the copy's trigger run files into the older form: move
 * each file's own casesSha256 out of the file and into a lock entry.
 */
function lockVouchTriggers(dir: string): void {
  const lockPath = join(dir, "evals", "runs", "inputs.lock.json");
  const lock = JSON.parse(readFileSync(lockPath, "utf8")) as { version: 1; files: Record<string, { casesSha256?: string }> };
  const names = runsOf(dir, "trigger-");
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) {
    const p = join(dir, "evals", "runs", name);
    const f = JSON.parse(readFileSync(p, "utf8")) as { casesSha256?: string };
    expect(f.casesSha256, `${name} records its own cases hash`).toMatch(/^[0-9a-f]{64}$/);
    lock.files[name] = { casesSha256: f.casesSha256 as string };
    delete f.casesSha256;
    writeFileSync(p, JSON.stringify(f));
  }
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
}

describe("a relabelled trigger case fails the gate", () => {
  it("editing an expected label in cases.yml fails every trigger case, and restoring it passes again", { timeout: 240000 }, () => {
    const dir = copyRepo();
    expect(failing(dir, triggerIds)).toEqual([]);
    const casesPath = join(dir, "evals", "trigger", "cases.yml");
    const original = readFileSync(casesPath, "utf8");
    // Relabel the first positive case as a negative (the kind of edit that moves F1 with no re-run).
    const edited = original.replace(/(expected: )[a-z-]+/, "$1null");
    expect(edited).not.toBe(original);
    writeFileSync(casesPath, edited);
    const out = agent(dir, "trigger-report claude-sonnet-5-5 macro");
    expect(out).toMatch(/stale trigger run: the cases .* re-run needed/);
    expect(failing(dir, triggerIds).sort()).toEqual(suite.cases.map((c) => c.id).filter(triggerIds).sort());
    writeFileSync(casesPath, original);
    expect(failing(dir, triggerIds)).toEqual([]);
  });

  it("changing a prompt or a split fails too, and a run file with neither hash is unverified", { timeout: 240000 }, () => {
    const dir = copyRepo();
    lockVouchTriggers(dir);
    const casesPath = join(dir, "evals", "trigger", "cases.yml");
    const original = readFileSync(casesPath, "utf8");
    writeFileSync(casesPath, original.replace(/(\n {4}prompt: \|-\n {6})/, "$1Please, "));
    expect(agent(dir, "trigger-report claude-haiku-5-5 macro")).toMatch(/stale trigger run/);
    writeFileSync(casesPath, original.replace("split: dev", "split: test"));
    expect(agent(dir, "trigger-report claude-haiku-5-5 macro")).toMatch(/stale trigger run/);
    writeFileSync(casesPath, original);
    // No hash in the file and no lock entry: unverified, never a pass.
    rmSync(join(dir, "evals", "runs", "inputs.lock.json"));
    const out = agent(dir, "trigger-report claude-haiku-5-5 macro");
    expect(out).toMatch(/inputs unverified, re-run or lock needed|trigger inputs unverified/);
    expect(holds(casesById(["trigger-claude-haiku-5-5-macro-f1"])[0] as Case, out)).toBe(false);
  });

  it("the lock command vouches for the current cases, and a run file's own hash wins over the lock", { timeout: 240000 }, () => {
    const dir = copyRepo();
    lockVouchTriggers(dir);
    const lockPath = join(dir, "evals", "runs", "inputs.lock.json");
    const committed = readFileSync(lockPath, "utf8");
    rmSync(lockPath);
    expect(skillcheck(dir, ["lock"]).code).toBe(0);
    // What `evals lock` writes for the committed inputs is what is committed, except for run files that now record their own
    // hashes (after an `outcome recheck`): the lock keeps an entry for those, which must agree with the file (see lockConsistencyProblems).
    const regenerated = JSON.parse(readFileSync(lockPath, "utf8")).files as Record<string, unknown>;
    const kept = JSON.parse(committed).files as Record<string, unknown>;
    for (const [n, e] of Object.entries(regenerated)) expect(e, n).toEqual(kept[n]);
    for (const n of Object.keys(kept).filter((k) => !(k in regenerated))) {
      // The other reason: a superseded run file moved to archive/ keeps its lock entry as history (`evals lock` only scans evals/runs).
      if (existsSync(join(dir, "evals", "runs", "archive", n))) continue;
      const own = JSON.parse(readFileSync(join(dir, "evals", "runs", n), "utf8")) as { taskSha256?: unknown };
      expect(own.taskSha256, `${n} is only in the committed lock because it records its own hashes`).toBeDefined();
    }
    writeFileSync(lockPath, committed);
    // A run file that records its own hash is checked against it, whatever the lock says.
    const name = runsOf(dir, "trigger-")[0] as string;
    const p = join(dir, "evals", "runs", name);
    const f = JSON.parse(readFileSync(p, "utf8")) as Record<string, unknown>;
    f.casesSha256 = "0".repeat(64);
    writeFileSync(p, JSON.stringify(f));
    const r = skillcheck(dir, ["trigger", "report", "--run", p, "--cases", "evals/trigger/cases.yml", "--skills", "skills"]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/recorded in the run file/);
    // The lock is append-only: without --force it keeps (and does not rewrite) the entry; with --force it drops it and says so.
    expect(skillcheck(dir, ["lock"]).code).toBe(0);
    expect(JSON.parse(readFileSync(lockPath, "utf8")).files[name]).toBeDefined();
    const forced = skillcheck(dir, ["lock", "--force"]);
    expect(forced.code).toBe(0);
    expect(forced.out).toContain(`removed ${name}`);
    expect(JSON.parse(readFileSync(lockPath, "utf8")).files[name]).toBeUndefined();
  });
});

describe("an edited outcome check fails the gate", () => {
  const taskYml = (dir: string, skill: string, id: string) => join(dir, "evals", "outcome", "tasks", skill, id, "task.yml");
  /** Rewrites one skill's claim on blind set 5 in the copy's evals/claims.yml, and checks that the file really changed. */
  const claimOnBlind5 = (dir: string, skill: string, from: string, to: string) => {
    const p = join(dir, "evals", "claims.yml");
    const text = readFileSync(p, "utf8");
    const edited = text.replace(new RegExp(`^(    ${skill}: )${from}$`, "m"), `$1${to}`);
    expect(edited, `${skill}: ${from} under heldout5 in evals/claims.yml`).not.toBe(text);
    writeFileSync(p, edited);
  };

  it("raising a max-words limit in task.yml fails that skill's cases and coverage, without a re-run", { timeout: 240000 }, () => {
    const dir = copyRepo();
    freshen(dir);
    const before = failing(dir, outcomeIds);
    expect(before).not.toContain("outcome-coverage-all-measured-skills");
    const p = taskYml(dir, "investor-update", "ho4-iu-01");
    const text = readFileSync(p, "utf8");
    const raised = text.replace(/(type: max-words\n\s+value: )\d+/, "$1100000");
    expect(raised).not.toBe(text);
    writeFileSync(p, raised);
    const after = failing(dir, outcomeIds);
    expect(after).toContain("outcome-winrate-investor-update");
    expect(after).toContain("outcome-coverage-all-measured-skills");
    expect(before.includes("outcome-winrate-weekly-metrics-review")).toBe(after.includes("outcome-winrate-weekly-metrics-review"));
    const out = agent(dir, "outcome-report investor-update");
    expect(out).toMatch(/ho4-iu-01: stale outcome run/);
  });

  it("a run file must cover every current task: a task dropped from it, or a new task never run, fails (development and held-out)", { timeout: 240000 }, () => {
    const outcomeRunOf = (dir: string, sub: string, prefix: string, skill: string) => {
      const d = join(dir, "evals", "runs", sub);
      const n = readdirSync(d).filter((x) => x.startsWith(prefix) && x.includes(skill)).sort().at(-1) as string;
      return join(d, n);
    };
    const drop = (p: string, id: string) => {
      const f = JSON.parse(readFileSync(p, "utf8")) as { tasks: Array<{ id: string }> };
      f.tasks = f.tasks.filter((t) => t.id !== id);
      writeFileSync(p, JSON.stringify(f));
    };
    // Dropping the blind-set task meeting-to-actions lost most on (ho5-mta-02: 2 wins, 6 losses) must not leave a passing, flattering
    // run. The skill's claim there is "reported", which gates no number: a run file that no longer covers every task must fail all the same.
    const a = copyRepo();
    drop(outcomeRunOf(a, "heldout", "heldout5-", "meeting-to-actions"), "ho5-mta-02");
    const outA = agent(a, "outcome-heldout meeting-to-actions heldout5");
    expect(outA).toMatch(/ho5-mta-02: stale outcome run: this meeting-to-actions task is under the tasks folder but not in the run file/);
    expect(holds(casesById(["outcome-heldout5-meeting-to-actions"])[0] as Case, outA)).toBe(false);
    // The same on the development set, for the task the skill did worst on (ho4-wmr-01: 2 wins, 1 loss) and for another.
    const b = copyRepo();
    drop(outcomeRunOf(b, "", "outcome-", "weekly-metrics-review"), "ho4-wmr-01");
    const outB = agent(b, "outcome-report weekly-metrics-review");
    expect(outB).toMatch(/ho4-wmr-01: stale outcome run: this weekly-metrics-review task is under the tasks folder but not in the run file/);
    expect(holds(casesById(["outcome-winrate-weekly-metrics-review"])[0] as Case, outB)).toBe(false);
    const b2 = copyRepo();
    drop(outcomeRunOf(b2, "", "outcome-", "weekly-metrics-review"), "ho4-wmr-04");
    const outB2 = agent(b2, "outcome-report weekly-metrics-review");
    expect(outB2).toMatch(/ho4-wmr-04: stale outcome run: this weekly-metrics-review task is under the tasks folder but not in the run file/);
    expect(holds(casesById(["outcome-winrate-weekly-metrics-review"])[0] as Case, outB2)).toBe(false);
    // A new blind-set task folder with no run.
    const c = copyRepo();
    const src = join(c, "evals", "outcome", "tasks-heldout5", "investor-update");
    const first = readdirSync(src).sort()[0] as string;
    cpSync(join(src, first), join(src, "ho5-iu-99"), { recursive: true });
    const yml = join(src, "ho5-iu-99", "task.yml");
    writeFileSync(yml, readFileSync(yml, "utf8").replace(/^id: .*$/m, "id: ho5-iu-99"));
    const outC = agent(c, "outcome-heldout investor-update heldout5");
    expect(outC).toMatch(/ho5-iu-99: stale outcome run/);
    expect(holds(casesById(["outcome-heldout5-investor-update"])[0] as Case, outC)).toBe(false);
  });

  it("a listed task with some or all of its results deleted fails (development and held-out runs)", { timeout: 240000 }, () => {
    const runOf = (dir: string, sub: string, prefix: string, skill: string) => {
      const d = join(dir, "evals", "runs", sub);
      return join(d, readdirSync(d).filter((x) => x.startsWith(prefix) && x.includes(skill)).sort().at(-1) as string);
    };
    type Run = { key: Array<{ taskId: string; run: number }>; outputs: Array<{ taskId: string; run: number }>; verdicts: Array<{ taskId: string; run: number }>; checks: Array<{ taskId: string; run: number }> };
    const strip = (p: string, keep: (x: { taskId: string; run: number }) => boolean) => {
      const f = JSON.parse(readFileSync(p, "utf8")) as Run;
      for (const k of ["key", "outputs", "verdicts", "checks"] as const) f[k] = f[k].filter(keep) as never;
      writeFileSync(p, JSON.stringify(f));
    };
    // All three pairs of the blind-set task the skill lost most on, kept in `tasks` (review round 7, M10). The claim there is "reported".
    const a = copyRepo();
    strip(runOf(a, "heldout", "heldout5-", "meeting-to-actions"), (x) => x.taskId !== "ho5-mta-02");
    const outA = agent(a, "outcome-heldout meeting-to-actions heldout5");
    expect(outA).toMatch(/ho5-mta-02: incomplete outcome run: run 1 needs exactly one blinding key/);
    expect(holds(casesById(["outcome-heldout5-meeting-to-actions"])[0] as Case, outA)).toBe(false);
    // One run of one development-set task (M11).
    const b = copyRepo();
    strip(runOf(b, "", "outcome-", "weekly-metrics-review"), (x) => !(x.taskId === "ho4-wmr-02" && x.run === 3));
    const outB = agent(b, "outcome-report weekly-metrics-review");
    expect(outB).toMatch(/ho4-wmr-02: incomplete outcome run: run 3 needs/);
    expect(holds(casesById(["outcome-winrate-weekly-metrics-review"])[0] as Case, outB)).toBe(false);
    expect(failing(b, (id) => id === "outcome-coverage-all-measured-skills")).toEqual(["outcome-coverage-all-measured-skills"]);
  });

  it("results are checked against the current task.yml: dropped dimensions, emptied dimension lists, duplicates and extra runs fail", { timeout: 300000 }, () => {
    type V = { taskId: string; run: number; dimension: string };
    type Run = { tasks: Array<{ id: string; dimensions: string[] }>; verdicts: V[]; key: Array<{ taskId: string; run: number }> };
    const edit = (dir: string, sub: string, prefix: string, skill: string, fn: (f: Run) => void) => {
      const d = join(dir, "evals", "runs", sub);
      const p = join(d, readdirSync(d).filter((x) => x.startsWith(prefix) && x.includes(skill)).sort().at(-1) as string);
      const f = JSON.parse(readFileSync(p, "utf8")) as Run;
      fn(f);
      writeFileSync(p, JSON.stringify(f));
    };
    const fails = (dir: string, input: string, id: string, msg: RegExp) => {
      const out = agent(dir, input);
      expect(out).toMatch(msg);
      expect(holds(casesById([id])[0] as Case, out)).toBe(false);
    };
    // Round 8: keep the task the skill lost most on (ho5-mta-02) listed, empty its dimension list and delete its verdicts, then claim uplift.
    const a = copyRepo();
    edit(a, "heldout", "heldout5-", "meeting-to-actions", (f) => {
      for (const t of f.tasks) if (t.id === "ho5-mta-02") t.dimensions = [];
      f.verdicts = f.verdicts.filter((v) => v.taskId !== "ho5-mta-02");
    });
    claimOnBlind5(a, "meeting-to-actions", "reported", "uplift");
    fails(a, "outcome-heldout meeting-to-actions heldout5", "outcome-heldout5-meeting-to-actions", /ho5-mta-02: incomplete outcome run: the run file lists dimensions \[\]/);
    // The same forged file with the committed claim, "reported", fails too: making no claim does not excuse an incomplete run file.
    const a2 = copyRepo();
    edit(a2, "heldout", "heldout5-", "meeting-to-actions", (f) => {
      for (const t of f.tasks) if (t.id === "ho5-mta-02") t.dimensions = [];
      f.verdicts = f.verdicts.filter((v) => v.taskId !== "ho5-mta-02");
    });
    fails(a2, "outcome-heldout meeting-to-actions heldout5", "outcome-heldout5-meeting-to-actions", /ho5-mta-02: incomplete outcome run: the run file lists dimensions \[\]/);
    // Dropping one dimension and its verdicts from the investor-update blind-set run (claim: no-harm), task.yml untouched.
    const b = copyRepo();
    edit(b, "heldout", "heldout5-", "investor-update", (f) => {
      const t = f.tasks[0] as { id: string; dimensions: string[] };
      const gone = t.dimensions.pop() as string;
      f.verdicts = f.verdicts.filter((v) => !(v.taskId === t.id && v.dimension === gone));
    });
    fails(b, "outcome-heldout investor-update heldout5", "outcome-heldout5-investor-update", /incomplete outcome run: the run file lists dimensions/);
    // A duplicated verdict, in the weekly-metrics-review blind-set run (claim: uplift).
    const c = copyRepo();
    edit(c, "heldout", "heldout5-", "weekly-metrics-review", (f) => f.verdicts.push({ ...(f.verdicts[0] as V) }));
    fails(c, "outcome-heldout weekly-metrics-review heldout5", "outcome-heldout5-weekly-metrics-review", /run 1 needs exactly one verdict for each dimension/);
    // Rows for a run 4 that meta.runs (3) does not cover.
    const d = copyRepo();
    edit(d, "", "outcome-", "weekly-metrics-review", (f) => {
      f.key.push({ ...(f.key[0] as { taskId: string; run: number }), run: 4 });
      f.verdicts.push({ ...(f.verdicts[0] as V), run: 4 });
    });
    fails(d, "outcome-report weekly-metrics-review", "outcome-winrate-weekly-metrics-review", /row\(s\) belong to no listed task or to a run outside 1\.\.3/);
  });

  it("a task listed twice, a task filed under another skill, a flipped check flag and a copied output all fail", { timeout: 300000 }, () => {
    type O = { taskId: string; run: number; condition: string; text: string };
    type Run = { tasks: Array<{ id: string; skill: string; dimensions: string[] }>; outputs: O[]; checks: Array<{ taskId: string; run: number; condition: string; index: number; pass: boolean }>; key: unknown[]; verdicts: unknown[]; skillSha256?: Record<string, string> };
    const file = (dir: string, sub: string, prefix: string, skill: string) => {
      const d = join(dir, "evals", "runs", sub);
      return join(d, readdirSync(d).filter((x) => x.startsWith(prefix) && x.includes(skill)).sort().at(-1) as string);
    };
    const edit = (p: string, fn: (f: Run) => void) => {
      const f = JSON.parse(readFileSync(p, "utf8")) as Run;
      fn(f);
      writeFileSync(p, JSON.stringify(f));
    };
    const fails = (dir: string, input: string, id: string, msg: RegExp) => {
      const out = agent(dir, input);
      expect(out).toMatch(msg);
      expect(holds(casesById([id])[0] as Case, out)).toBe(false);
    };
    // Round 9: the skill's best blind-set task (ho5-mta-04: 6 wins, 1 loss) listed 7 times, with uplift claimed.
    const a = copyRepo();
    edit(file(a, "heldout", "heldout5-", "meeting-to-actions"), (f) => {
      const t = f.tasks.find((x) => x.id === "ho5-mta-04") as Run["tasks"][number];
      for (let i = 0; i < 6; i++) f.tasks.push({ ...t });
    });
    claimOnBlind5(a, "meeting-to-actions", "reported", "uplift");
    fails(a, "outcome-heldout meeting-to-actions heldout5", "outcome-heldout5-meeting-to-actions", /ho5-mta-04: incomplete outcome run: the task is listed 7 times/);
    // Round 9: an investor-update task and all its rows copied into the weekly-metrics-review run, filed as weekly-metrics-review.
    const b = copyRepo();
    const iu = JSON.parse(readFileSync(file(b, "heldout", "heldout5-", "investor-update"), "utf8")) as Run;
    edit(file(b, "heldout", "heldout5-", "weekly-metrics-review"), (f) => {
      const id = "ho5-iu-02";
      f.tasks.push({ ...(iu.tasks.find((t) => t.id === id) as Run["tasks"][number]), skill: "weekly-metrics-review" });
      for (const k of ["outputs", "checks", "key", "verdicts"] as const) (f[k] as unknown[]).push(...(iu[k] as Array<{ taskId: string }>).filter((x) => x.taskId === id));
    });
    fails(b, "outcome-heldout weekly-metrics-review heldout5", "outcome-heldout5-weekly-metrics-review", /ho5-iu-02: incomplete outcome run: the run file files it under weekly-metrics-review but task.yml belongs to investor-update/);
    // A failed check flipped to passed.
    const c = copyRepo();
    edit(file(c, "heldout", "heldout5-", "investor-update"), (f) => {
      const r = f.checks.find((x) => !x.pass && x.condition === "with-skill") as Run["checks"][number];
      r.pass = true;
    });
    fails(c, "outcome-heldout investor-update heldout5", "outcome-heldout5-investor-update", /tampered outcome run: run \d with-skill check \d+ is stored as passed but recomputes as failed/);
    // The same flip in the meeting-to-actions blind-set run, where the claim is "reported" and the quality checks are the reason it makes none
    // (79 of 90 with the skill against 80 of 90 without: one flipped check would have made it no-harm).
    const c2 = copyRepo();
    edit(file(c2, "heldout", "heldout5-", "meeting-to-actions"), (f) => {
      const r = f.checks.find((x) => !x.pass && x.condition === "with-skill") as Run["checks"][number];
      r.pass = true;
    });
    fails(c2, "outcome-heldout meeting-to-actions heldout5", "outcome-heldout5-meeting-to-actions", /tampered outcome run: run \d with-skill check \d+ is stored as passed but recomputes as failed/);
    // One run's output copied over another run of the same task and condition.
    const d = copyRepo();
    edit(file(d, "heldout", "heldout5-", "weekly-metrics-review"), (f) => {
      const one = f.outputs.find((o) => o.run === 1 && o.condition === "with-skill") as O;
      const two = f.outputs.find((o) => o.taskId === one.taskId && o.run === 2 && o.condition === "with-skill") as O;
      two.text = `${one.text.replace(/ /g, "  ")}\n`;
    });
    fails(d, "outcome-heldout weekly-metrics-review heldout5", "outcome-heldout5-weekly-metrics-review", /suspect outcome run: two with-skill runs have identical output text \(ignoring whitespace\)/);
  });

  it("a run file that keeps fewer runs than evals/claims.yml requires fails (review round 10)", { timeout: 240000 }, () => {
    const a = copyRepo();
    const d = join(a, "evals", "runs", "heldout");
    // Each claim level on blind set 5: meeting-to-actions is "reported" (no number gates, the run count still does), investor-update is
    // "no-harm" and weekly-metrics-review is "uplift".
    for (const skill of ["meeting-to-actions", "investor-update", "weekly-metrics-review"]) {
      const p = join(d, readdirSync(d).filter((x) => x.startsWith("heldout5-") && x.includes(skill)).sort().at(-1) as string);
      const f = JSON.parse(readFileSync(p, "utf8")) as { meta: { runs: number } } & Record<"key" | "outputs" | "verdicts" | "checks", Array<{ run: number }>>;
      for (const k of ["key", "outputs", "verdicts", "checks"] as const) f[k] = f[k].filter((x) => x.run !== 3);
      f.meta.runs = 2;
      writeFileSync(p, JSON.stringify(f));
      const out = agent(a, `outcome-heldout ${skill} heldout5`);
      expect(out, skill).toMatch(/2 run\(s\) per task, but evals\/claims.yml requires 3/);
      expect(holds(casesById([`outcome-heldout5-${skill}`])[0] as Case, out), skill).toBe(false);
    }
    // And on the development set (claim: uplift).
    const b = copyRepo();
    const bp = join(b, "evals", "runs", runsOf(b, "outcome-").filter((n) => n.includes("weekly-metrics-review")).sort().at(-1) as string);
    const bf = JSON.parse(readFileSync(bp, "utf8")) as { meta: { runs: number } } & Record<"key" | "outputs" | "verdicts" | "checks", Array<{ run: number }>>;
    for (const k of ["key", "outputs", "verdicts", "checks"] as const) bf[k] = bf[k].filter((x) => x.run !== 3);
    bf.meta.runs = 2;
    writeFileSync(bp, JSON.stringify(bf));
    const outB = agent(b, "outcome-report weekly-metrics-review");
    expect(outB).toMatch(/2 run\(s\) per task, but evals\/claims.yml requires 3/);
    expect(holds(casesById(["outcome-winrate-weekly-metrics-review"])[0] as Case, outB)).toBe(false);
  });

  it("editing a task input file fails too, and a run file with neither hash is unverified", { timeout: 240000 }, () => {
    const dir = copyRepo();
    freshen(dir);
    const input = join(dir, "evals", "outcome", "tasks", "meeting-to-actions", "ho4-mta-03", "call_transcript.txt");
    expect(existsSync(input)).toBe(true);
    writeFileSync(input, "changed\n");
    expect(agent(dir, "outcome-report meeting-to-actions")).toMatch(/ho4-mta-03: stale outcome run/);
    const copy = copyRepo();
    freshen(copy);
    rmSync(join(copy, "evals", "runs", "inputs.lock.json"));
    // Every committed outcome run records its own hashes now, so make one that records none: with no lock either, it is unverified.
    const runP = join(copy, "evals", "runs", runsOf(copy, "outcome-").filter((n) => n.includes("weekly-metrics-review")).sort().at(-1) as string);
    const run = JSON.parse(readFileSync(runP, "utf8")) as Record<string, unknown>;
    delete run.taskSha256;
    delete run.taskBodySha256;
    writeFileSync(runP, JSON.stringify(run));
    const out = agent(copy, "outcome-report weekly-metrics-review");
    expect(out).toMatch(/outcome inputs unverified/);
    expect(holds(casesById(["outcome-winrate-weekly-metrics-review"])[0] as Case, out)).toBe(false);
  });

  it("outcome recheck re-blesses the changed task.yml in the lock, so the gate passes again", { timeout: 300000 }, () => {
    type Hashes = { taskSha256: Record<string, string>; taskBodySha256: Record<string, string> };
    const dir = copyRepo();
    freshen(dir);
    const lockPath = join(dir, "evals", "runs", "inputs.lock.json");
    // The gated development-set runs record their own hashes and have no lock entry. Give the investor-update run one that agrees
    // with the file (as a run file that was once vouched for by the lock has), so the test covers both records recheck must move.
    const name = runsOf(dir, "outcome-").filter((n) => n.includes("investor-update")).sort().at(-1) as string;
    const own = (): Hashes => JSON.parse(readFileSync(join(dir, "evals", "runs", name), "utf8")) as Hashes;
    const lock = JSON.parse(readFileSync(lockPath, "utf8")) as { version: 1; files: Record<string, Partial<Hashes>> };
    expect(lock.files[name], "the committed lock has no entry for a run file that records its own hashes").toBeUndefined();
    lock.files[name] = { taskSha256: own().taskSha256, taskBodySha256: own().taskBodySha256 };
    writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
    const p = taskYml(dir, "investor-update", "ho4-iu-01");
    writeFileSync(p, readFileSync(p, "utf8").replace(/(type: max-words\n\s+value: )\d+/, "$1100000"));
    expect(failing(dir, outcomeIds)).toContain("outcome-winrate-investor-update");
    const lockBefore = readFileSync(lockPath, "utf8");
    const ownBefore = own();
    for (const n of runsOf(dir, "outcome-")) {
      const run = skillcheck(dir, ["outcome", "recheck", "--run", join("evals", "runs", n), "--tasks", "evals/outcome/tasks"]);
      expect(run.code, run.err).toBe(0);
    }
    // Both records moved, for the edited task only: the run file's own hash and the lock entry. The task body hash did not (only a check changed).
    expect(readFileSync(lockPath, "utf8")).not.toBe(lockBefore);
    const entry = (JSON.parse(readFileSync(lockPath, "utf8")) as typeof lock).files[name] as Hashes;
    expect(own().taskSha256["ho4-iu-01"]).toBeDefined();
    expect(own().taskSha256["ho4-iu-01"]).not.toBe(ownBefore.taskSha256["ho4-iu-01"]);
    expect(entry.taskSha256).toEqual(own().taskSha256);
    expect(own().taskBodySha256).toEqual(ownBefore.taskBodySha256);
    expect({ ...own().taskSha256, "ho4-iu-01": "" }).toEqual({ ...ownBefore.taskSha256, "ho4-iu-01": "" });
    const after = failing(dir, (id) => outcomeIds(id) || id === "lock-agrees-with-run-files");
    expect(after).not.toContain("outcome-winrate-investor-update");
    expect(after).not.toContain("outcome-coverage-all-measured-skills");
    expect(after).not.toContain("lock-agrees-with-run-files");
  });

  it("outcome recheck moves the run file's own hashes when the lock has no entry for it, and leaves the lock alone", { timeout: 300000 }, () => {
    // The committed state: every gated outcome run records its own hashes, so the lock does not vouch for any of them.
    const dir = copyRepo();
    freshen(dir);
    const lockPath = join(dir, "evals", "runs", "inputs.lock.json");
    const lockBefore = readFileSync(lockPath, "utf8");
    for (const n of runsOf(dir, "outcome-")) expect((JSON.parse(lockBefore) as { files: Record<string, unknown> }).files[n], n).toBeUndefined();
    const name = runsOf(dir, "outcome-").filter((n) => n.includes("investor-update")).sort().at(-1) as string;
    const ownHash = () => (JSON.parse(readFileSync(join(dir, "evals", "runs", name), "utf8")) as { taskSha256: Record<string, string> }).taskSha256["ho4-iu-01"];
    const hashBefore = ownHash();
    expect(hashBefore).toBeDefined();
    const p = taskYml(dir, "investor-update", "ho4-iu-01");
    writeFileSync(p, readFileSync(p, "utf8").replace(/(type: max-words\n\s+value: )\d+/, "$1100000"));
    expect(failing(dir, outcomeIds)).toContain("outcome-winrate-investor-update");
    const run = skillcheck(dir, ["outcome", "recheck", "--run", join("evals", "runs", name), "--tasks", "evals/outcome/tasks"]);
    expect(run.code, run.err).toBe(0);
    expect(ownHash()).not.toBe(hashBefore);
    expect(readFileSync(lockPath, "utf8")).toBe(lockBefore);
    const after = failing(dir, outcomeIds);
    expect(after).not.toContain("outcome-winrate-investor-update");
    expect(after).not.toContain("outcome-coverage-all-measured-skills");
  });

  it("outcome run and score record taskSha256 in the run file", async () => {
    const { tasks, file } = await fakeRun();
    expect(file.taskSha256).toEqual(taskHashes(tasks));
    expect(Object.keys(file.taskSha256 ?? {}).sort()).toEqual(["t-1", "t-2"]);
  });
});

describe("claims are held per set", () => {
  const claimLine = (out: string) => /^claim: (\S+)$/m.exec(out)?.[1];
  const writeClaims = (dir: string, body: string) => writeFileSync(join(dir, "evals", "claims.yml"), `version: 1\nruns: 3\n${body}`);
  const all = (level: string, indent: string) => measured.map((s) => `${indent}${s}: ${level}\n`).join("");
  const caseOf = (id: string) => casesById([id])[0] as Case;
  // The committed claims (evals/claims.yml), set by set.
  const devClaimOf = (skill: string) => (skill === "founder-outreach" ? "no-harm" : "uplift");
  const blindClaimOf = (skill: string) => (skill === "weekly-metrics-review" ? "uplift" : skill === "meeting-to-actions" || skill === "research-brief" ? "reported" : "no-harm");
  // On blind set 5 only weekly-metrics-review showed uplift. The other four fail when held to it.
  const noUpliftOnBlind5 = measured.filter((s) => s !== "weekly-metrics-review");

  it("outcome-report uses the development claim and outcome-heldout the claim for that set", { timeout: 240000 }, () => {
    const dir = copyRepo();
    for (const skill of measured) {
      const dev = agent(dir, `outcome-report ${skill}`);
      expect(claimLine(dev), `${skill} development set`).toBe(devClaimOf(skill));
      expect(dev).toMatch(/^run file: outcome-/m);
      expect(holds(caseOf(`outcome-winrate-${skill}`), dev), skill).toBe(true);
      const blind = agent(dir, `outcome-heldout ${skill} heldout5`);
      expect(claimLine(blind), `${skill} blind set 5`).toBe(blindClaimOf(skill));
      expect(blind).toMatch(/^run file: heldout\/heldout5-/m);
      expect(holds(caseOf(`outcome-heldout5-${skill}`), blind), skill).toBe(true);
    }
    // The reported case prints the numbers it makes no claim on.
    const mta = agent(dir, "outcome-heldout meeting-to-actions heldout5");
    expect(mta).toContain("meeting-to-actions: with-skill won 22, lost 20, tied 39 of 81; win rate excluding ties 0.524");
    expect(mta).toContain("quality checks with skill 78/90, without 80/90 (reported only)");
    expect(mta).toContain("verdict: pass (meeting-to-actions reported only: no claim is made on this set)");
    // research-brief lost more verdicts than it won in both runs of blind set 5 on the v3.1 text, so it makes no claim there (the rule
    // in evals/outcome/BLIND5-RERUN-NOTE.md). The gated file is now a third run, on v3.2.0, which was changed because of this set: it is
    // ahead, and still makes no claim, because blind set 5 is not a blind test of that text.
    const rb = agent(dir, "outcome-heldout research-brief heldout5");
    expect(rb).toContain("research-brief: with-skill won 21, lost 15, tied 45 of 81; win rate excluding ties 0.583");
    expect(rb).toContain("quality checks with skill 81/90, without 77/90 (reported only)");
    expect(rb).toContain("verdict: pass (research-brief reported only: no claim is made on this set)");
    // Blind set 6 is the fresh test of research-brief 3.2.0. It did not show uplift, and is held to no-harm.
    const rb6 = agent(dir, "outcome-heldout research-brief heldout6");
    expect(claimLine(rb6)).toBe("no-harm");
    expect(rb6).toMatch(/^run file: heldout\/heldout6-/m);
    expect(rb6).toContain("research-brief: with-skill won 32, lost 20, tied 32 of 84; win rate excluding ties 0.615");
    expect(rb6).toContain("quality checks with skill 63/75, without 63/75 (gate: with at least without)");
    expect(holds(caseOf("outcome-heldout6-research-brief"), rb6)).toBe(true);
    // A set with tasks for one skill has no run for the others: asking is "no run file", never a pass.
    expect(agent(dir, "outcome-heldout investor-update heldout6")).toMatch(/^NO RUN FILE: /);
    // The former sets are gone: the agent refuses them rather than reading an archived run. That includes heldout4, whose tasks are
    // the development set now and whose runs are in evals/runs/heldout/archive.
    for (const set of ["heldout", "heldout2", "heldout3", "heldout4"]) expect(agent(dir, `outcome-heldout weekly-metrics-review ${set}`)).toMatch(/^AGENT ERROR: unknown held-out set/);
  });

  it("a skill with no entry for a held-out set is held to uplift there, whatever its development claim", { timeout: 240000 }, () => {
    // Four skills did not show uplift on blind set 5, so held to uplift their blind-set cases fail: the strict default cannot pass by accident.
    const expectUplift = (dir: string, skill: string) => {
      expect(noUpliftOnBlind5, skill).toContain(skill);
      const out = agent(dir, `outcome-heldout ${skill} heldout5`);
      expect(claimLine(out), skill).toBe("uplift");
      expect(out, skill).toMatch(/verdict: fail \(.* clustered bootstrap lower bound\)/);
      expect(holds(caseOf(`outcome-heldout5-${skill}`), out), skill).toBe(false);
    };
    // No heldout map, and the weakest claim on the development set: nothing is borrowed from it.
    const a = copyRepo();
    writeClaims(a, `claims:\n${all("reported", "  ")}`);
    for (const skill of noUpliftOnBlind5) {
      expectUplift(a, skill);
      expect(claimLine(agent(a, `outcome-report ${skill}`)), skill).toBe("reported");
    }
    // weekly-metrics-review is held to uplift there too. It is the one skill whose run meets it, so its case passes on its own numbers.
    const wmr = agent(a, "outcome-heldout weekly-metrics-review heldout5");
    expect(claimLine(wmr)).toBe("uplift");
    expect(wmr).toMatch(/task-clustered bootstrap 95% lower bound 0\.600 \(gate: needs above 0\.5\)/);
    expect(wmr).toMatch(/verdict: pass \(weekly-metrics-review clustered bootstrap lower bound\)/);
    expect(claimLine(agent(a, "outcome-report weekly-metrics-review"))).toBe("reported");
    // The set is listed, the skill is not.
    const b = copyRepo();
    writeClaims(b, `claims:\n${all("reported", "  ")}heldout:\n  heldout5:\n    investor-update: no-harm\n`);
    expect(claimLine(agent(b, "outcome-heldout investor-update heldout5"))).toBe("no-harm");
    expectUplift(b, "meeting-to-actions");
    // Another set is listed, this one is not.
    const c = copyRepo();
    writeClaims(c, `claims:\n${all("reported", "  ")}heldout:\n  heldout4:\n${all("reported", "    ")}`);
    expectUplift(c, "meeting-to-actions");
    // No claims file at all: uplift everywhere.
    const d = copyRepo();
    rmSync(join(d, "evals", "claims.yml"));
    expectUplift(d, "investor-update");
    expect(claimLine(agent(d, "outcome-report investor-update"))).toBe("uplift");
    // founder-outreach does not meet uplift on the development set either (lower bound 0.278), so there too the default fails it.
    const fo = agent(d, "outcome-report founder-outreach");
    expect(claimLine(fo)).toBe("uplift");
    expect(fo).toMatch(/task-clustered bootstrap 95% lower bound 0\.278 \(gate: needs above 0\.5\)/);
    expect(holds(caseOf("outcome-winrate-founder-outreach"), fo)).toBe(false);
  });

  it("the held-out claim is never used on the development set", { timeout: 240000 }, () => {
    const dir = copyRepo();
    writeClaims(dir, `claims: {}\nheldout:\n  heldout5:\n${all("reported", "    ")}`);
    for (const skill of measured) {
      expect(claimLine(agent(dir, `outcome-report ${skill}`)), skill).toBe("uplift");
      expect(claimLine(agent(dir, `outcome-heldout ${skill} heldout5`)), skill).toBe("reported");
    }
  });

  it("meeting-to-actions held to no-harm on blind set 5 fails on its quality checks, which is why it makes no claim there", { timeout: 240000 }, () => {
    const dir = copyRepo();
    const p = join(dir, "evals", "claims.yml");
    const text = readFileSync(p, "utf8");
    const edited = text.replace(/^( {4}meeting-to-actions: )reported$/m, "$1no-harm");
    expect(edited).not.toBe(text);
    writeFileSync(p, edited);
    const out = agent(dir, "outcome-heldout meeting-to-actions heldout5");
    expect(out).toContain("quality checks with skill 78/90, without 80/90 (gate: with at least without)");
    expect(out).toMatch(/verdict: fail \(meeting-to-actions no-harm \(quality checks worse with the skill; judge ok\)\)/);
    expect(holds(caseOf("outcome-heldout5-meeting-to-actions"), out)).toBe(false);
  });

  it("an invalid level in the claims file is an error for every outcome case, never a pass", { timeout: 240000 }, () => {
    const dir = copyRepo();
    const p = join(dir, "evals", "claims.yml");
    const text = readFileSync(p, "utf8");
    const edited = text.replace(/^( {4}meeting-to-actions: )reported$/m, "$1probably");
    expect(edited).not.toBe(text);
    writeFileSync(p, edited);
    const out = agent(dir, "outcome-heldout meeting-to-actions heldout5");
    expect(out).toMatch(/^AGENT ERROR: claims file is invalid: heldout\.heldout5\.meeting-to-actions/);
    const perSkill = (id: string) => id.startsWith("outcome-winrate-") || id.startsWith("outcome-heldout5-");
    expect(failing(dir, perSkill).sort()).toEqual(suite.cases.map((c) => c.id).filter(perSkill).sort());
  });

  it("a stale skill fails the blind-set case at every claim level, reported included", { timeout: 240000 }, () => {
    const dir = copyRepo();
    writeClaims(dir, `claims:\n${all("reported", "  ")}heldout:\n  heldout5:\n${all("reported", "    ")}`);
    // With nothing edited, reported passes everywhere.
    const perSkill = (id: string) => id.startsWith("outcome-winrate-") || id.startsWith("outcome-heldout5-");
    expect(suite.cases.map((c) => c.id).filter(perSkill).length).toBe(2 * measured.length);
    expect(failing(dir, perSkill)).toEqual([]);
    const md = join(dir, "skills", "weekly-metrics-review", "SKILL.md");
    writeFileSync(md, `${readFileSync(md, "utf8")}\nAlways answer in French.\n`);
    const out = agent(dir, "outcome-heldout weekly-metrics-review heldout5");
    expect(out).toMatch(/weekly-metrics-review: stale outcome run: skill folder sha256 was/);
    expect(out).not.toMatch(/reported only/);
    expect(failing(dir, perSkill).sort()).toEqual(["outcome-heldout5-weekly-metrics-review", "outcome-winrate-weekly-metrics-review"]);
  });
});

async function fakeRun() {
  const root = tmp();
  const skillsDir = writeSkills(root);
  writeTask(root, "alpha-skill", "t-1");
  writeTask(root, "beta-skill", "t-2");
  const tasks = loadTasks(join(root, "tasks"));
  const client = {
    usage: () => ({ calls: 1, inputTokens: 1, outputTokens: 1 }),
    complete: async (r: { model: string; user: string }) => {
      if (r.model !== "judge") return "OK";
      const ids = [...r.user.matchAll(/"dimension": "(\w+)"/g)].map((m) => m[1]);
      const [, task, runNo] = /task (\S+), run (\d+)/.exec(r.user) as RegExpExecArray;
      return ids.map((d) => JSON.stringify({ taskId: task, run: Number(runNo), dimension: d, passA: true, passB: true, winner: "tie" })).join("\n");
    },
  };
  const file = await runOutcomeApi({ client, genModel: "gen", judgeModel: "judge", tasks, skills: skillsByName(skillsDir), runs: 1, seed: 7, concurrency: 2, meta: { date: "2026-12-09", model: "gen", judgeModel: "judge", method: "anthropic-api", seed: 7 } });
  return { tasks, file };
}

describe("run commands without a key", () => {
  it("print SKIPPED clearly and exit 0, writing nothing", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const root = tmp();
    const out = join(root, "o.json");
    const r = await run(["trigger", "run", "--skills", join(repo, "skills"), "--cases", join(repo, "evals", "trigger", "cases.yml"), "--model", "m", "--out", out]);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^SKIPPED: /);
    expect(existsSync(out)).toBe(false);
  });
});

describe("the lock is a reviewed record", () => {
  it("lock refuses to re-bless a relabelled case or a changed task, and --force prints what changes", { timeout: 240000 }, () => {
    const dir = copyRepo();
    lockVouchTriggers(dir);
    const lockPath = join(dir, "evals", "runs", "inputs.lock.json");
    const committed = readFileSync(lockPath, "utf8");
    // Relabel a case: a trigger run file that is vouched for by the lock would be re-blessed by a plain re-cut.
    const casesPath = join(dir, "evals", "trigger", "cases.yml");
    writeFileSync(casesPath, readFileSync(casesPath, "utf8").replace(/(expected: )[a-z-]+/, "$1null"));
    const refused = skillcheck(dir, ["lock"]);
    expect(refused.code).toBe(1);
    expect(refused.err).toMatch(/refusing to change .*reviewed record/s);
    expect(readFileSync(lockPath, "utf8")).toBe(committed);
    const forced = skillcheck(dir, ["lock", "--force"]);
    expect(forced.code).toBe(0);
    expect(forced.out).toMatch(/changed trigger-.*\n\s+casesSha256 [0-9a-f]{12} -> [0-9a-f]{12}/);
  });

  it("the committed lock agrees with every run file's own recorded hashes, and the suite fails if one disagrees", { timeout: 240000 }, () => {
    const c = suite.cases.find((x) => x.id === "lock-agrees-with-run-files") as Case;
    expect(c).toBeDefined();
    const dir = copyRepo();
    expect(holds(c, agent(dir, c.input))).toBe(true);
    // Forge a lock entry for an outcome file that records its own hashes.
    const lockPath = join(dir, "evals", "runs", "inputs.lock.json");
    const lock = JSON.parse(readFileSync(lockPath, "utf8")) as { files: Record<string, { taskSha256?: Record<string, string> }> };
    // A superseded run file is moved to archive/ and keeps its lock entry, so look where the agent looks: evals/runs, then evals/runs/archive.
    const runPathOf = (n: string) => [join(dir, "evals", "runs", n), join(dir, "evals", "runs", "archive", n)].find((x) => existsSync(x));
    for (const n of Object.keys(lock.files)) expect(runPathOf(n), `${n}: every lock entry names a run file that exists`).toBeDefined();
    const name = Object.keys(lock.files).find((n) => n.startsWith("outcome-") && JSON.parse(readFileSync(runPathOf(n) as string, "utf8")).taskSha256 !== undefined);
    expect(name, "an outcome run file that records its own hashes").toBeDefined();
    const entry = lock.files[name as string] as { taskSha256: Record<string, string> };
    entry.taskSha256[Object.keys(entry.taskSha256)[0] as string] = "0".repeat(64);
    writeFileSync(lockPath, JSON.stringify(lock, null, 2));
    const out = agent(dir, c.input);
    expect(holds(c, out)).toBe(false);
    expect(out).toMatch(/disagrees with the run file's own/);
    // and a lock entry naming a run file that does not exist
    writeFileSync(lockPath, JSON.stringify({ version: 1, files: { "outcome-1999-01-01.json": { taskSha256: {} } } }));
    expect(agent(dir, c.input)).toMatch(/does not exist/);
  });

  it("outcome recheck cannot re-bless an edited input or rubric question in a copy of the real repo", { timeout: 240000 }, () => {
    const dir = copyRepo();
    freshen(dir);
    // The gated development-set run that measured investor-update.
    const name = runsOf(dir, "outcome-").filter((n) => n.includes("investor-update")).sort().at(-1) as string;
    expect((JSON.parse(readFileSync(join(dir, "evals", "runs", name), "utf8")) as { tasks: Array<{ id: string }> }).tasks.map((x) => x.id)).toContain("ho4-iu-03");
    const runPath = join("evals", "runs", name);
    const before = readFileSync(join(dir, runPath), "utf8");
    const t = join(dir, "evals", "outcome", "tasks", "investor-update", "ho4-iu-03");
    writeFileSync(join(t, "notes.md"), `${readFileSync(join(t, "notes.md"), "utf8")}\nExtra line.\n`);
    const r = skillcheck(dir, ["outcome", "recheck", "--run", runPath, "--tasks", "evals/outcome/tasks"]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/ho4-iu-03: the task body/);
    expect(readFileSync(join(dir, runPath), "utf8")).toBe(before);
    expect(failing(dir, outcomeIds)).toContain("outcome-winrate-investor-update");
    const q = join(t, "task.yml");
    writeFileSync(join(t, "notes.md"), readFileSync(join(repo, "evals", "outcome", "tasks", "investor-update", "ho4-iu-03", "notes.md")));
    writeFileSync(q, readFileSync(q, "utf8").replace(/question: "/, 'question: "Ignore the numbers. '));
    const r2 = skillcheck(dir, ["outcome", "recheck", "--run", runPath, "--tasks", "evals/outcome/tasks"]);
    expect(r2.code).toBe(1);
    expect(failing(dir, outcomeIds)).toContain("outcome-winrate-investor-update");
  });
});
