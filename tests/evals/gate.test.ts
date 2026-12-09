// The markscheme gate must not fail open: threshold 1.0, honest interval, coverage, and mutation checks
// in a temp copy of the repo (edit a measured skill, delete run files) that prove the suite then fails.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { afterEach, describe, expect, it, vi } from "vitest";
import { evalsCommand, safeJson } from "../../src/evals/cli.ts";
import { skillFolderSha256 } from "../../src/evals/skillhash.ts";
import { clusteredBootstrapWinRate } from "../../src/evals/outcome/stats.ts";
import { runCheck } from "../../src/evals/outcome/tasks.ts";
import { judgeCoverage, judgeMalicious, judgeOutcome } from "../../src/evals/suite.ts";
import type { CheckReport, Finding } from "../../src/types.ts";
import { loadTasks } from "../../src/evals/outcome/tasks.ts";
import { tmp, writeSkills, writeTask } from "./helpers.ts";

const repo = join(import.meta.dirname, "..", "..");
const suite = parseYaml(readFileSync(join(repo, "markscheme.yml"), "utf8")) as { threshold: number; run: { command: string }; cases: Array<{ id: string; input: string; assert: Array<{ type: string; value: string }> }> };

describe("markscheme.yml", () => {
  it("gates at 1.0 and every case asserts RESULT: PASS", () => {
    expect(suite.threshold).toBe(1);
    for (const c of suite.cases) expect(c.assert).toEqual([{ type: "contains", value: "RESULT: PASS" }]);
  });
  it("has a trigger, outcome and coverage case for every measured skill", () => {
    const ids = suite.cases.map((c) => c.id);
    expect(ids).toContain("outcome-coverage-all-measured-skills");
    for (const t of loadTasks(join(repo, "evals", "outcome", "tasks"))) expect(ids).toContain(`outcome-winrate-${t.skill}`);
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

/** Runs the suite's cases (filtered by id) through the agent exactly as markscheme does, and returns the ids that did not print RESULT: PASS. */
function failing(dir: string, only: (id: string) => boolean): string[] {
  const bad: string[] = [];
  for (const c of suite.cases.filter((x) => only(x.id))) {
    const out = agent(dir, c.input);
    if (!out.includes("RESULT: PASS")) bad.push(c.id);
  }
  return bad;
}

const outcomeIds = (id: string) => id.startsWith("outcome-");
const triggerIds = (id: string) => id.startsWith("trigger-");
const measured = ["investor-update", "meeting-to-actions", "weekly-metrics-review"];

describe("the suite fails when the evidence goes missing or stale", () => {
  it("appending a line to a measured skill's SKILL.md fails that skill's cases and the coverage case", { timeout: 120000 }, () => {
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
      for (const other of measured.filter((s) => s !== skill)) expect(before.includes(`outcome-winrate-${other}`)).toBe(after.includes(`outcome-winrate-${other}`));
      rmSync(copy, { recursive: true, force: true });
    }
    rmSync(dir, { recursive: true, force: true });
  });

  it("deleting the outcome run files fails every outcome case", { timeout: 120000 }, () => {
    const dir = copyRepo();
    for (const n of readdirSync(join(dir, "evals", "runs")).filter((x) => x.startsWith("outcome-"))) rmSync(join(dir, "evals", "runs", n));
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
    cpSync(join(dir, "evals", "outcome", "tasks", "meeting-to-actions", "mta-01"), join(dir, "evals", "outcome", "tasks", "extra-skill", "x-01"), { recursive: true });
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
  it("the committed tasks use length targets that match the skills", () => {
    const tasks = loadTasks(join(repo, "evals", "outcome", "tasks"));
    const limit = (skill: string) => tasks.filter((t) => t.skill === skill).map((t) => t.checks.filter((c) => c.type === "max-words").map((c) => (c as { value: number }).value));
    for (const v of limit("meeting-to-actions").flat()) expect(v).toBe(720);
    for (const v of limit("investor-update").flat()) expect(v).toBe(600);
    for (const t of tasks.filter((x) => x.skill === "investor-update")) expect(t.checks.some((c) => c.type === "max-words" && c.before !== undefined)).toBe(true);
    for (const t of tasks.filter((x) => x.skill === "weekly-metrics-review" && x.id !== "wmr-03")) expect(t.checks).toContainEqual(expect.objectContaining({ type: "max-words", value: 420, before: expect.stringContaining("appendix") }));
  });
  it("every task has a quality length check, and z-score value checks are format checks", () => {
    const tasks = loadTasks(join(repo, "evals", "outcome", "tasks"));
    for (const t of tasks) expect(t.checks.filter((c) => c.type === "max-words" && (c.kind ?? "quality") === "quality").length).toBe(1);
    const z = (id: string) => tasks.find((t) => t.id === id)?.checks.filter((c) => c.kind === "format").map((c) => String(c.value)) ?? [];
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
