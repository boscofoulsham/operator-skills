import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { wilsonInterval } from "../../src/evals/outcome/stats.ts";
import { devClaim, heldoutClaim, judgeBenign, judgeClean, judgeMalicious, judgeOutcome, judgeStale, judgeTrigger, latestRunFile, maxSeverity, newestOutcomeFor, NO_HARM_MIN_WIN_RATE, OUTCOME_CLAIMS, parseClaims, parseClaimsFile, parseExpected } from "../../src/evals/suite.ts";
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
    // The committed file, on the development set (the tasks the skills were edited against): uplift for four skills, no-harm for founder-outreach.
    expect(parseClaims(readFileSync(join(repoRoot, "evals", "claims.yml"), "utf8"))).toEqual({ "meeting-to-actions": "uplift", "investor-update": "uplift", "weekly-metrics-review": "uplift", "research-brief": "uplift", "founder-outreach": "no-harm" });
    expect(parseClaimsFile(readFileSync(join(repoRoot, "evals", "claims.yml"), "utf8")).runs).toBe(3);
  });
  it("outcome reported: no number gates, the numbers are still printed, and an unmeasured skill or a wrong run count still fails", () => {
    const rate = (pass: number, total: number) => ({ pass, total, rate: total ? pass / total : null });
    const mk = (wins: number, losses: number, ties: number, b: [number, number] | null, qw: [number, number], qo: [number, number], runs = 3) => ({ skills: [{ skill: "s", tasks: 5, runs, pairwise: { n: wins + losses + ties, wins, losses, ties, winRate: wins + losses ? wins / (wins + losses) : null, tiesAsHalf: null, wilson95: null, bootstrap95: b, perTask: [] }, dimensions: [], checks: { quality: { withSkill: rate(...qw), withoutSkill: rate(...qo) }, format: { withSkill: rate(0, 0), withoutSkill: rate(0, 0) } }, passK: { withSkill: null, withoutSkill: null }, meanPass1: { withSkill: null, withoutSkill: null }, leaks: null }] });
    expect(OUTCOME_CLAIMS).toEqual(["uplift", "no-harm", "reported"]);
    // meeting-to-actions on blind set 5: 15 wins, 17 losses, 49 ties, quality checks 79/90 with the skill against 80/90 without.
    const mta = mk(15, 17, 49, [0.276, 0.724], [79, 90], [80, 90]);
    const out = judgeOutcome(mta, "heldout/h5.json", "s", "reported", 3);
    expect(out).toEqual([
      "run file: heldout/h5.json",
      "claim: reported",
      "s: with-skill won 15, lost 17, tied 49 of 81; win rate excluding ties 0.469",
      "quality checks with skill 79/90, without 80/90 (reported only)",
      "task-clustered bootstrap 95% interval 0.276 to 0.724 (reported only)",
      "RESULT: PASS (s reported only: no claim is made on this set)",
    ]);
    // The same numbers fail both quality claims, which is why no claim is made: reported is the only level they pass.
    expect(judgeOutcome(mta, "heldout/h5.json", "s", "no-harm", 3).at(-1)).toMatch(/^RESULT: FAIL.*quality checks worse with the skill; judge ok/);
    expect(judgeOutcome(mta, "heldout/h5.json", "s", "uplift", 3).at(-1)).toMatch(/^RESULT: FAIL/);
    // One more passed check with the skill would have met no-harm, so the claim turns on a single check.
    expect(judgeOutcome(mk(15, 17, 49, [0.276, 0.724], [80, 90], [80, 90]), "heldout/h5.json", "s", "no-harm", 3).at(-1)).toMatch(/^RESULT: PASS/);
    // No number can fail it: every verdict lost, every check failed, no decisive verdicts, no interval, no checks at all.
    expect(judgeOutcome(mk(0, 30, 0, [0, 0], [0, 10], [10, 10]), "h.json", "s", "reported", 3).at(-1)).toBe("RESULT: PASS (s reported only: no claim is made on this set)");
    const empty = judgeOutcome(mk(0, 0, 0, null, [0, 0], [0, 0]), "h.json", "s", "reported", 3);
    expect(empty.at(-1)).toBe("RESULT: PASS (s reported only: no claim is made on this set)");
    expect(empty.join("\n")).toMatch(/win rate excluding ties n\/a[\s\S]*interval n\/a to n\/a \(reported only\)/);
    // It never prints a gate, because nothing gates.
    expect(out.join("\n")).not.toMatch(/gate:/);
    // What still fails: the skill is not in the run, or the run count is not the required one (more or fewer).
    expect(judgeOutcome(mta, "h.json", "other", "reported", 3)).toEqual(["run file: h.json", "RESULT: FAIL (other was not measured in this run)"]);
    expect(judgeOutcome(mk(15, 17, 49, [0.276, 0.724], [79, 90], [80, 90], 2), "h.json", "s", "reported", 3).at(-1)).toBe("RESULT: FAIL (s run count)");
    expect(judgeOutcome(mk(15, 17, 49, [0.276, 0.724], [79, 90], [80, 90], 4), "h.json", "s", "reported", 3).join("\n")).toMatch(/4 run\(s\) per task, but evals\/claims.yml requires 3[\s\S]*RESULT: FAIL/);
    // The default claim is uplift, never reported.
    expect(judgeOutcome(mta, "h.json", "s").join("\n")).toMatch(/claim: uplift[\s\S]*RESULT: FAIL/);
  });
  it("claims are per set: `claims` is the development set, `heldout.<set>` a held-out set, and an unlisted skill or set is held to uplift", () => {
    const text = "version: 1\nruns: 3\nclaims:\n  a: no-harm\n  b: reported\nheldout:\n  heldout5:\n    a: reported\n    c: no-harm\n  heldout6: {}\n";
    const file = parseClaimsFile(text);
    expect(file).toEqual({ runs: 3, claims: { a: "no-harm", b: "reported" }, heldout: { heldout5: { a: "reported", c: "no-harm" }, heldout6: {} } });
    expect(parseClaims(text)).toEqual({ a: "no-harm", b: "reported" });
    // The development set.
    expect(devClaim(file, "a")).toBe("no-harm");
    expect(devClaim(file, "b")).toBe("reported");
    expect(devClaim(file, "c")).toBe("uplift"); // listed only for a held-out set
    expect(devClaim(file, "zzz")).toBe("uplift");
    // A held-out set: its own entry, never the development claim.
    expect(heldoutClaim(file, "heldout5", "a")).toBe("reported");
    expect(heldoutClaim(file, "heldout5", "c")).toBe("no-harm");
    expect(heldoutClaim(file, "heldout5", "b")).toBe("uplift"); // reported on the development set, not listed here
    expect(heldoutClaim(file, "heldout5", "zzz")).toBe("uplift");
    expect(heldoutClaim(file, "heldout6", "a")).toBe("uplift"); // the set is listed, the skill is not
    expect(heldoutClaim(file, "heldout9", "a")).toBe("uplift"); // the set is not listed
    // No heldout map at all: every skill is held to uplift on every held-out set.
    const none = parseClaimsFile("version: 1\nruns: 3\nclaims:\n  a: reported\n");
    expect(none.heldout).toEqual({});
    expect(heldoutClaim(none, "heldout5", "a")).toBe("uplift");
    // Names that are properties of every object are not entries.
    for (const k of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(devClaim(file, k)).toBe("uplift");
      expect(heldoutClaim(file, k, "a")).toBe("uplift");
      expect(heldoutClaim(file, "heldout5", k)).toBe("uplift");
    }
  });
  it("the claims file rejects an invalid level or shape in the held-out map", () => {
    const base = "version: 1\nruns: 3\nclaims:\n  a: uplift\n";
    expect(() => parseClaimsFile(`${base}heldout:\n  heldout5:\n    a: probably\n`)).toThrow(/claims file is invalid: heldout\.heldout5\.a/);
    expect(() => parseClaimsFile(`${base}heldout:\n  heldout5:\n    a: Reported\n`)).toThrow(/claims file is invalid/);
    expect(() => parseClaimsFile(`${base}heldout:\n  heldout5:\n    a:\n`)).toThrow(/claims file is invalid/);
    expect(() => parseClaimsFile(`${base}heldout:\n  heldout5: no-harm\n`)).toThrow(/claims file is invalid/);
    expect(() => parseClaimsFile(`${base}heldout:\n  - heldout5\n`)).toThrow(/claims file is invalid/);
    expect(() => parseClaimsFile(`${base}heldout: no-harm\n`)).toThrow(/claims file is invalid/);
    // A misspelt key is not silently ignored (which would hold nothing to the intended claim, or hide a typo).
    expect(() => parseClaimsFile(`${base}held-out:\n  heldout5:\n    a: no-harm\n`)).toThrow(/claims file is invalid/);
    // An invalid level on the development set is still rejected, and reported is a valid level there too.
    expect(() => parseClaimsFile("version: 1\nruns: 3\nclaims:\n  a: none\n")).toThrow(/claims file is invalid: claims\.a/);
    expect(parseClaims("version: 1\nruns: 3\nclaims:\n  a: reported\n")).toEqual({ a: "reported" });
  });
  it("the committed claims file: on the development set uplift for four skills and no-harm for founder-outreach; on blind set 5 uplift for weekly-metrics-review, no-harm for two and reported for meeting-to-actions and research-brief; on blind set 6 no-harm for research-brief", () => {
    const text = readFileSync(join(repoRoot, "evals", "claims.yml"), "utf8");
    const file = parseClaimsFile(text);
    const skills = ["investor-update", "meeting-to-actions", "research-brief", "founder-outreach", "weekly-metrics-review"];
    expect(Object.keys(file.claims).sort()).toEqual([...skills].sort());
    for (const s of skills) expect(devClaim(file, s), s).toBe(s === "founder-outreach" ? "no-harm" : "uplift");
    // Two held-out sets: blind set 5 for all five skills and blind set 6 for research-brief alone. The former heldout4 entry is gone,
    // because its tasks are the development set now.
    expect(file.heldout).toEqual({
      heldout5: { "weekly-metrics-review": "uplift", "investor-update": "no-harm", "founder-outreach": "no-harm", "research-brief": "reported", "meeting-to-actions": "reported" },
      heldout6: { "research-brief": "no-harm" },
    });
    expect(heldoutClaim(file, "heldout6", "research-brief")).toBe("no-harm");
    for (const s of skills) expect(heldoutClaim(file, "heldout5", s), s).toBe(s === "weekly-metrics-review" ? "uplift" : s === "meeting-to-actions" || s === "research-brief" ? "reported" : "no-harm");
    for (const s of skills) expect(heldoutClaim(file, "heldout4", s), s).toBe("uplift");
    // The header says why each weaker claim is what it is, in plain sentences with no em-dashes: the two development-set intervals
    // that reach below 0.5, and on blind set 5 the lost verdicts and quality checks of the two skills that make no claim.
    const header = text.slice(0, text.indexOf("version: 1"));
    expect(header).toContain("0.48");
    expect(header).toContain("0.28");
    expect(header).toContain("20 / 27, then 22 / 25");
    expect(header).toContain("15 / 17, then 22 / 20");
    expect(header).toContain("79 then 78 of 90, against 80");
    expect(header).toContain("BLIND5-RERUN-NOTE.md");
    expect(header).toContain("BLIND6-PREREGISTRATION.md");
    expect(header).toContain("32 won, 20 lost, 32 tied");
    expect(header).toContain("Only weekly-metrics-review showed it");
    expect(header).not.toContain("heldout4");
    expect(header).not.toMatch(/[\u2013\u2014]/);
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
