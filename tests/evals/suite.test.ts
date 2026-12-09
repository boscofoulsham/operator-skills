import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { judgeBenign, judgeClean, judgeMalicious, judgeOutcome, judgeTrigger, latestRunFile, maxSeverity, parseExpected } from "../../src/evals/suite.ts";
import type { CheckReport, Finding, TriggerReport } from "../../src/types.ts";
import { tmp } from "./helpers.ts";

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
  it("outcome: win rate must be strictly above 0.5 and null is a failure", () => {
    const mk = (winRate: number | null) => ({ skills: [{ skill: "s", tasks: 1, runs: 1, pairwise: { wins: 1, losses: 1, ties: 0, winRate, wilson95: null }, dimensions: [], checks: { withSkill: { pass: 0, total: 0, rate: null }, withoutSkill: { pass: 0, total: 0, rate: null } }, passK: { withSkill: null, withoutSkill: null }, meanPass1: { withSkill: null, withoutSkill: null } }] });
    expect(judgeOutcome(mk(0.75), "o.json", "s").at(-1)).toMatch(/PASS/);
    expect(judgeOutcome(mk(0.5), "o.json", "s").at(-1)).toMatch(/FAIL/);
    expect(judgeOutcome(mk(null), "o.json", "s").at(-1)).toMatch(/FAIL/);
    expect(judgeOutcome(mk(1), "o.json", "other").at(-1)).toMatch(/not measured/);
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
    for (const input of ["trigger-report macro", "outcome-report investor-update"]) {
      const r = run(input, join(dir, "runs"));
      expect(r.code).toBe(3);
      expect(r.out).toMatch(/^NO RUN FILE: there is no evals\/runs\/(trigger|outcome)-\*\.json yet/);
      expect(r.out).not.toContain("RESULT: PASS");
    }
  });
  it("reports an unrecognised input as an agent error, never a pass", () => {
    const r = run("dance", tmp());
    expect(r.code).toBe(3);
    expect(r.out).toContain("AGENT ERROR");
  });
});
