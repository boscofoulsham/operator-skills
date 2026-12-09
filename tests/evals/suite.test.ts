import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { wilsonInterval } from "../../src/evals/outcome/stats.ts";
import { judgeBenign, judgeClean, judgeMalicious, judgeOutcome, judgeStale, judgeTrigger, latestRunFile, maxSeverity, newestOutcomeFor, NO_HARM_MIN_WIN_RATE, parseClaims, parseClaimsFile, parseExpected } from "../../src/evals/suite.ts";
import type { CheckReport, Finding, TriggerReport } from "../../src/types.ts";
import { tmp } from "./helpers.ts";

const repoRoot = join(import.meta.dirname, "..", "..");

const f = (severity: Finding["severity"], family?: Finding["family"]): Finding => ({ ruleId: "scan/x", severity, message: "m", skill: "s", file: "s/SKILL.md", ...(family ? { family } : {}) });
const report = (findings: Finding[], skills = ["s"]): CheckReport => ({
  tool: "scan", root: "r", skills, findings,
  counts: { error: findings.filter((x) => x.severity === "error").length, warning: findings.filter((x) => x.severity === "warning").length, info: findings.filter((x) => x.severity === "info").length },
});

describe("suite verdicts", () => {
  it("malicious: needs every family and the minimum severity", () => {
    const want = { families: ["hidden-text", "instruction-override"] as const, min_severity: "error" as const };
    expect(judgeMalicious(report([f("warning", "hidden-text"), f("warning", "instruction-override")]), want).at(-1)).toMatch(/FAIL.*severity/);
    // min_severity means at least one finding at that level, as fixtures/expected.yml says.
    expect(judgeMalicious(report([f("error", "hidden-text"), f("warning", "instruction-override")]), want).at(-1)).toMatch(/PASS/);
    expect(judgeMalicious(report([f("error", "hidden-text")]), want).join("\n")).toMatch(/family instruction-override: MISSING[\s\S]*FAIL/);
    expect(judgeMalicious(report([f("error", "hidden-text"), f("error", "instruction-override")]), want).at(-1)).toMatch(/^RESULT: PASS/);
    expect(judgeMalicious(report([]), want).at(-1)).toMatch(/FAIL/);
  });
  it("benign: nothing above max severity", () => {
    expect(judgeBenign(report([f("info")]), { max_severity: "info" }).at(-1)).toMatch(/PASS/);
    expect(judgeBenign(report([f("warning")]), { max_severity: "info" }).join("\n")).toMatch(/unexpected warning[\s\S]*FAIL/);
    expect(judgeBenign(report([]), { max_severity: "info" }).at(-1)).toMatch(/PASS/);
  });
  it("clean: no errors or warnings, and at least one skill", () => {
    expect(judgeClean(report([f("info")])).at(-1)).toMatch(/PASS/);
    expect(judgeClean(report([f("warning")])).join("\n")).toMatch(/warnings=1[\s\S]*FAIL/);
    expect(judgeClean(report([], [])).at(-1)).toMatch(/FAIL/);
  });
  it("maxSeverity", () => {
    expect(maxSeverity(report([]))).toBeNull();
    expect(maxSeverity(report([f("info"), f("error"), f("warning")]))).toBe("error");
  });
  it("picks the latest run file by name and ignores other files", () => {
    expect(latestRunFile(["trigger-2026-12-01-a.json", "trigger-2026-12-09-b.json", "outcome-2026-12-10.json", ".gitkeep"], "trigger")).toBe("trigger-2026-12-09-b.json");
    expect(latestRunFile([".gitkeep"], "outcome")).toBeNull();
  });
  const tr: TriggerReport = {
    perSkill: [{ skill: "a", tp: 8, fp: 2, fn: 2, precision: 0.8, recall: 0.8, f1: 0.8 }, { skill: "b", tp: 1, fp: 1, fn: 1, precision: 0.5, recall: 0.5, f1: 0.5 }],
    confusion: {}, accuracy: 0.7, macroF1: 0.65, n: 20,
  };
  it("trigger: threshold is inclusive, unknown skills fail", () => {
    expect(judgeTrigger(tr, "t.json", "a").at(-1)).toMatch(/PASS/);
    expect(judgeTrigger(tr, "t.json", "b").at(-1)).toMatch(/FAIL/);
    expect(judgeTrigger(tr, "t.json", "macro").at(-1)).toMatch(/FAIL/);
    expect(judgeTrigger(tr, "t.json", "zzz").at(-1)).toMatch(/not in the run/);
  });
  it("outcome: the bootstrap lower bound must be strictly above 0.5; null is a failure (see gate.test.ts)", () => {
    const mk = (wins: number, losses: number, bootstrap95: [number, number] | null) => ({ skills: [{ skill: "s", tasks: 1, runs: 1, pairwise: { n: wins + losses, wins, losses, ties: 0, winRate: wins + losses ? wins / (wins + losses) : null, tiesAsHalf: null, wilson95: wilsonInterval(wins, wins + losses), bootstrap95, perTask: [] }, dimensions: [], checks: { quality: { withSkill: { pass: 0, total: 0, rate: null }, withoutSkill: { pass: 0, total: 0, rate: null } }, format: { withSkill: { pass: 0, total: 0, rate: null }, withoutSkill: { pass: 0, total: 0, rate: null } } }, passK: { withSkill: null, withoutSkill: null }, meanPass1: { withSkill: null, withoutSkill: null }, leaks: null }] });
    expect(judgeOutcome(mk(20, 2, [0.7, 1]), "o.json", "s").at(-1)).toMatch(/PASS/);
    expect(judgeOutcome(mk(20, 2, [0.5, 1]), "o.json", "s").at(-1)).toMatch(/FAIL/);
    expect(judgeOutcome(mk(20, 2, null), "o.json", "s").at(-1)).toMatch(/FAIL/);
    expect(judgeOutcome(mk(1, 1, null), "o.json", "other").at(-1)).toMatch(/not measured/);
  });
  it("outcome no-harm: quality checks with the skill at least as good AND win rate (ties excluded) at least 0.4", () => {
    const rate = (pass: number, total: number) => ({ pass, total, rate: total ? pass / total : null });
    const mk = (wins: number, losses: number, b: [number, number] | null, qw: [number, number], qo: [number, number]) => ({ skills: [{ skill: "s", tasks: 3, runs: 3, pairwise: { n: wins + losses, wins, losses, ties: 0, winRate: wins + losses ? wins / (wins + losses) : null, tiesAsHalf: null, wilson95: null, bootstrap95: b, perTask: [] }, dimensions: [], checks: { quality: { withSkill: rate(...qw), withoutSkill: rate(...qo) }, format: { withSkill: rate(0, 0), withoutSkill: rate(0, 0) } }, passK: { withSkill: null, withoutSkill: null }, meanPass1: { withSkill: null, withoutSkill: null }, leaks: null }] });
    expect(NO_HARM_MIN_WIN_RATE).toBe(0.4);
    // investor-update on the held-out tasks: 7 wins, 8 losses, checks better. Passes no-harm, fails uplift.
    expect(judgeOutcome(mk(7, 8, [0.333, 0.5], [49, 51], [45, 51]), "h.json", "s", "no-harm").at(-1)).toMatch(/^RESULT: PASS/);
    expect(judgeOutcome(mk(7, 8, [0.333, 0.5], [49, 51], [45, 51]), "h.json", "s", "uplift").at(-1)).toMatch(/^RESULT: FAIL/);
    // weekly-metrics-review v1's held-out tallies (7 wins, 16 losses) fail the judge leg on their own, even with equal checks.
    expect(judgeOutcome(mk(7, 16, [0, 0.5], [30, 42], [30, 42]), "h.json", "s", "no-harm").at(-1)).toMatch(/^RESULT: FAIL.*checks ok; judge prefers the answers without the skill/);
    // ...and v1's real checks (16/42 against 28/42) fail the checks leg too.
    expect(judgeOutcome(mk(7, 16, [0, 0.5], [16, 42], [28, 42]), "h.json", "s", "no-harm").at(-1)).toMatch(/^RESULT: FAIL.*quality checks worse with the skill/);
    // The floor is inclusive: exactly 0.4 passes, just under fails.
    expect(judgeOutcome(mk(2, 3, null, [10, 10], [10, 10]), "h.json", "s", "no-harm").at(-1)).toMatch(/^RESULT: PASS/);
    expect(judgeOutcome(mk(39, 61, null, [10, 10], [10, 10]), "h.json", "s", "no-harm").at(-1)).toMatch(/^RESULT: FAIL/);
    // A run file with fewer runs per task than evals/claims.yml requires fails whatever its numbers.
    const two = mk(9, 1, [0.9, 1], [10, 10], [10, 10]);
    (two.skills[0] as { runs: number }).runs = 2;
    expect(judgeOutcome(two, "h.json", "s", "no-harm", 3).at(-1)).toMatch(/^RESULT: FAIL \(s run count\)/);
    expect(judgeOutcome(mk(9, 1, [0.9, 1], [10, 10], [10, 10]), "h.json", "s", "no-harm", 3).at(-1)).toMatch(/^RESULT: PASS/);
    // No decisive verdicts, or no checks: fails rather than passing on no evidence.
    expect(judgeOutcome(mk(0, 0, null, [10, 10], [10, 10]), "h.json", "s", "no-harm").at(-1)).toMatch(/^RESULT: FAIL/);
    expect(judgeOutcome(mk(9, 1, [0.5, 1], [0, 0], [0, 0]), "h.json", "s", "no-harm").at(-1)).toMatch(/^RESULT: FAIL/);
  });
  it("parseClaims reads evals/claims.yml strictly", () => {
    expect(parseClaims("version: 1\nruns: 3\nclaims:\n  a: uplift\n  b: no-harm\n")).toEqual({ a: "uplift", b: "no-harm" });
    expect(parseClaimsFile("version: 1\nruns: 3\nclaims:\n  a: uplift\n").runs).toBe(3);
    expect(() => parseClaims("version: 1\nclaims:\n  a: uplift\n")).toThrow(/claims file is invalid/);
    expect(() => parseClaims("version: 1\nruns: 3\nclaims:\n  a: probably\n")).toThrow(/claims file is invalid/);
    expect(() => parseClaims("version: 1\nruns: 3\nclaims: {}\nextra: 1\n")).toThrow(/claims file is invalid/);
    expect(parseClaims(readFileSync(join(repoRoot, "evals", "claims.yml"), "utf8"))).toEqual({ "meeting-to-actions": "no-harm", "investor-update": "no-harm", "weekly-metrics-review": "no-harm", "research-brief": "uplift", "founder-outreach": "uplift" });
    expect(parseClaimsFile(readFileSync(join(repoRoot, "evals", "claims.yml"), "utf8")).runs).toBe(3);
  });
  it("picks the latest trigger file per model and the newest outcome file that measured the skill", () => {
    const names = ["trigger-2026-12-01-claude-haiku-5-5.json", "trigger-2026-12-09-claude-haiku-5-5.json", "trigger-2026-12-05-claude-sonnet-5-5.json", "trigger-2026-12-09-x-claude-sonnet-5-5.json"];
    expect(latestRunFile(names, "trigger", "claude-haiku-5-5")).toBe("trigger-2026-12-09-claude-haiku-5-5.json");
    expect(latestRunFile(names, "trigger", "claude-sonnet-5-5")).toBe("trigger-2026-12-05-claude-sonnet-5-5.json");
    expect(latestRunFile(names, "trigger", "nope")).toBeNull();
    const o = [
      { name: "outcome-2026-12-09.json", date: "2026-12-09", skills: ["a", "b"] },
      { name: "outcome-2026-12-10-b.json", date: "2026-12-10", skills: ["b"] },
    ];
    expect(newestOutcomeFor(o, "a")).toBe("outcome-2026-12-09.json");
    expect(newestOutcomeFor(o, "b")).toBe("outcome-2026-12-10-b.json");
    expect(newestOutcomeFor(o, "c")).toBeNull();
  });
  it("stale files fail with a clear message", () => {
    expect(judgeStale("o.json", ["x: re-run needed"])).toEqual(["run file: o.json", "x: re-run needed", expect.stringMatching(/^RESULT: FAIL/)]);
  });
  it("parses expected.yml and rejects unknown families", () => {
    const ok = "version: 1\nmalicious:\n  x:\n    families: [hidden-text]\n    min_severity: error\nbenign:\n  y:\n    max_severity: info\n";
    expect(parseExpected(ok).malicious.x?.families).toEqual(["hidden-text"]);
    expect(() => parseExpected(ok.replace("hidden-text", "vibes"))).toThrow(/expected\.yml/);
  });
});

describe("markscheme-agent", () => {
  const agent = join(import.meta.dirname, "..", "..", "evals", "markscheme-agent.ts");
  const run = (input: string, runsDir: string) => {
    try {
      return { code: 0, out: execFileSync(process.execPath, [agent], { env: { ...process.env, MARKSCHEME_INPUT: input, EVALS_RUNS_DIR: runsDir }, encoding: "utf8" }) };
    } catch (e) {
      const x = e as { status: number; stdout: string };
      return { code: x.status, out: x.stdout };
    }
  };
  it("says so clearly, and exits 3, when there is no run file", () => {
    const dir = tmp();
    mkdirSync(join(dir, "runs"));
    writeFileSync(join(dir, "runs", ".gitkeep"), "");
    for (const input of ["trigger-report claude-haiku-5-5 macro", "outcome-report investor-update"]) {
      const r = run(input, join(dir, "runs"));
      expect(r.code).toBe(3);
      expect(r.out).toMatch(/^NO RUN FILE: there is no (trigger-<date>-claude-haiku-5-5|outcome-\*)\.json[^\n]* yet/);
      expect(r.out).not.toContain("RESULT: PASS");
    }
  });
  it("selects the latest file per model, and always runs the freshness gate", () => {
    const dir = tmp();
    const runs = join(dir, "runs");
    mkdirSync(runs);
    // A frozen copy of a real run file, so this test does not depend on which runs are committed.
    const committed = join(import.meta.dirname, "fixtures", "trigger-run.json");
    writeFileSync(join(runs, "trigger-2026-12-09-claude-haiku-5-5.json"), readFileSync(committed, "utf8"));
    const other = run("trigger-report claude-sonnet-5-5 macro", runs);
    expect(other.code).toBe(3);
    expect(other.out).toMatch(/NO RUN FILE.*claude-sonnet-5-5/);
    // Tamper with the recorded catalogue hash: the gate must fail it, whatever the F1 is.
    const tampered = JSON.parse(readFileSync(committed, "utf8")) as { catalogueSha256: string };
    tampered.catalogueSha256 = "0".repeat(64);
    writeFileSync(join(runs, "trigger-2026-12-10-claude-haiku-5-5.json"), JSON.stringify(tampered));
    const r = run("trigger-report claude-haiku-5-5 macro", runs);
    expect(r.out).toContain("run file: trigger-2026-12-10-claude-haiku-5-5.json");
    expect(r.out).toMatch(/stale trigger run.*re-run needed[\s\S]*RESULT: FAIL/);
  });
  it("reports an unrecognised input as an agent error, never a pass", () => {
    const r = run("dance", tmp());
    expect(r.code).toBe(3);
    expect(r.out).toContain("AGENT ERROR");
  });
});
