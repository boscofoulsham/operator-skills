// Eval-integrity tests: stale-number gate, honest win-rate statistics, check kinds and equivalent figures, blinding leaks.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { evalsCommand } from "../../src/evals/cli.ts";
import { detectLeaks, findLeaks, leakTermsFor } from "../../src/evals/outcome/leaks.ts";
import { blindPackets, prepareOutcome, readOutcomeManifest, readOutcomeRunFile, runOutcomeApi, selectSkills, skillsByName } from "../../src/evals/outcome/ops.ts";
import { computeOutcomeReport, formatOutcomeReport, runAllChecks } from "../../src/evals/outcome/score.ts";
import { clusteredBootstrapWinRate } from "../../src/evals/outcome/stats.ts";
import { loadTasks, runCheck } from "../../src/evals/outcome/tasks.ts";
import { skillFolderSha256 } from "../../src/evals/skillhash.ts";
import { opaqueId, writeJson } from "../../src/evals/trigger/ops.ts";
import type { OutcomeRunFile } from "../../src/evals/outcome/types.ts";
import { CASES, casesYaml, tmp, writeSkills, writeTask } from "./helpers.ts";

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

describe("skill folder hash", () => {
  it("changes with content, ignores nothing, and is stable", () => {
    const skills = writeSkills(tmp());
    const dir = join(skills, "alpha-skill");
    const a = skillFolderSha256(dir);
    expect(skillFolderSha256(dir)).toBe(a);
    writeFileSync(join(dir, "references", "t.md"), "changed\n");
    expect(skillFolderSha256(dir)).not.toBe(a);
    expect(skillFolderSha256(join(skills, "beta-skill"))).not.toBe(skillFolderSha256(dir));
  });
});

describe("stale-number gate: trigger", () => {
  it("passes on the same skills and exits 1 after a description is edited", async () => {
    const root = tmp();
    const skills = writeSkills(root);
    const cases = join(root, "cases.yml");
    writeFileSync(cases, casesYaml());
    const picks = join(root, "p.jsonl");
    writeFileSync(picks, CASES.map((c) => JSON.stringify({ id: opaqueId(c.id, 7), pick: c.expected })).join("\n"));
    const out = join(root, "t.json");
    expect((await run(["trigger", "score", "--skills", skills, "--cases", cases, "--picks", picks, "--model", "m", "--method", "x", "--out", out])).code).toBe(0);
    expect((await run(["trigger", "report", "--run", out, "--cases", cases, "--skills", skills])).code).toBe(0);
    // Edit a description in a copy of the skills: the committed numbers no longer describe it.
    const copy = join(root, "copy");
    cpSync(skills, copy, { recursive: true });
    const md = join(copy, "alpha-skill", "SKILL.md");
    writeFileSync(md, readFileSync(md, "utf8").replace("Drafts alpha", "Writes alpha"));
    const r = await run(["trigger", "report", "--run", out, "--cases", cases, "--skills", copy]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/stale trigger run.*re-run needed/);
    // Without --skills the report still works (the gate is opt-in on the CLI, always on in CI).
    expect((await run(["trigger", "report", "--run", out, "--cases", cases])).code).toBe(0);
  });
});

function fakeApiRun(opts: { text?: string; sha?: boolean } = {}) {
  const root = tmp();
  const skillsDir = writeSkills(root);
  writeTask(root, "alpha-skill", "t-1");
  writeTask(root, "beta-skill", "t-2");
  const tasks = loadTasks(join(root, "tasks"));
  const skills = skillsByName(skillsDir);
  const client = {
    usage: () => ({ calls: 1, inputTokens: 1, outputTokens: 1 }),
    complete: async (r: { model: string; user: string }) => {
      if (r.model === "judge") {
        const ids = [...r.user.matchAll(/"dimension": "(\w+)"/g)].map((m) => m[1]);
        const [, task, runNo] = /task (\S+), run (\d+)/.exec(r.user)!;
        return ids.map((d) => JSON.stringify({ taskId: task, run: Number(runNo), dimension: d, passA: true, passB: true, winner: "tie" })).join("\n");
      }
      return r.user.includes("skill-context") ? (opts.text ?? "OK yes") : "no";
    },
  };
  return runOutcomeApi({ client, genModel: "gen", judgeModel: "judge", tasks, skills, runs: 1, seed: 7, concurrency: 2, meta: { date: "2026-12-09", model: "gen", judgeModel: "judge", method: "anthropic-api", seed: 7 } }).then((file) => ({ root, skillsDir, tasks, file }));
}

describe("stale-number gate: outcome", () => {
  it("API mode records a per-skill sha256 and a leak list", async () => {
    const { skillsDir, file } = await fakeApiRun();
    expect(file.skillSha256).toEqual({ "alpha-skill": skillFolderSha256(join(skillsDir, "alpha-skill")), "beta-skill": skillFolderSha256(join(skillsDir, "beta-skill")) });
    expect(file.leaks).toEqual([]);
  });
  it("report --skills passes when unchanged, exits 1 after an edit, and fails an unknown (old) file", async () => {
    const { root, skillsDir, file } = await fakeApiRun();
    const p = join(root, "o.json");
    writeJson(p, file);
    expect((await run(["outcome", "report", "--run", p, "--tasks", join(root, "tasks"), "--skills", skillsDir])).code).toBe(0);
    const copy = join(root, "copy");
    cpSync(skillsDir, copy, { recursive: true });
    writeFileSync(join(copy, "beta-skill", "references", "t.md"), "edited\n");
    const r = await run(["outcome", "report", "--run", p, "--tasks", join(root, "tasks"), "--skills", copy]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/beta-skill: stale outcome run.*re-run needed/);
    expect(r.err).not.toMatch(/alpha-skill/);
    // --skill restricts the gate to the skill asked about.
    expect((await run(["outcome", "report", "--run", p, "--tasks", join(root, "tasks"), "--skills", copy, "--skill", "alpha-skill"])).code).toBe(0);
    // An old file with no recorded hashes cannot pass.
    const old: Partial<OutcomeRunFile> = { ...file };
    delete old.skillSha256;
    delete old.leaks;
    const op = join(root, "old.json");
    writeJson(op, old);
    const o = await run(["outcome", "report", "--run", op, "--tasks", join(root, "tasks"), "--skills", skillsDir]);
    expect(o.code).toBe(1);
    expect(o.err).toMatch(/no skill sha256.*re-run needed/);
    expect(o.out).toMatch(/Blinding leaks: unknown/);
    expect(readOutcomeRunFile(op).leaks).toBeUndefined();
  });
  it("packet mode records the prepare-time folder hash", () => {
    const root = tmp();
    const skillsDir = writeSkills(root);
    writeTask(root, "alpha-skill", "t-1");
    const work = join(root, "w");
    const m = prepareOutcome({ tasks: loadTasks(join(root, "tasks")), skills: skillsByName(skillsDir), runs: 1, seed: 7, outDir: work });
    expect(m.skillSha256["alpha-skill"]).toBe(skillFolderSha256(join(skillsDir, "alpha-skill")));
    expect(readOutcomeManifest(work).leakTerms?.scriptNames).toContain("run.py");
  });
  it("--skill filters tasks for run and prepare, and rejects unknown names", async () => {
    const root = tmp();
    const skillsDir = writeSkills(root);
    writeTask(root, "alpha-skill", "t-1");
    writeTask(root, "beta-skill", "t-2");
    const tasksDir = join(root, "tasks");
    const work = join(root, "w");
    expect((await run(["outcome", "prepare", "--tasks", tasksDir, "--skills", skillsDir, "--out", work, "--runs", "1", "--skill", "beta-skill"])).code).toBe(0);
    expect(readOutcomeManifest(work).tasks).toEqual([{ id: "t-2", skill: "beta-skill" }]);
    expect((await run(["outcome", "prepare", "--tasks", tasksDir, "--skills", skillsDir, "--out", work, "--skill", "ghost"])).code).toBe(2);
    expect(selectSkills(loadTasks(tasksDir), ["alpha-skill"]).map((t) => t.id)).toEqual(["t-1"]);
  });
});

function syntheticFile(perTask: Array<{ id: string; wins: number; losses: number; ties?: number }>, extra: Partial<OutcomeRunFile> = {}): OutcomeRunFile {
  const f: OutcomeRunFile = { meta: { date: "d", model: "g", judgeModel: "j", method: "m", seed: 7, runs: 1 }, tasks: [], outputs: [], key: [], verdicts: [], checks: [], ...extra };
  for (const t of perTask) {
    f.tasks.push({ id: t.id, skill: "s", dimensions: [] });
    f.key.push({ taskId: t.id, run: 1, A: "with-skill" });
    const mk = (n: number, winner: "A" | "B" | "tie") => Array.from({ length: n }, (_, i) => ({ taskId: t.id, run: 1, dimension: `${winner}${i}`, winner, passA: true, passB: true }));
    f.verdicts.push(...mk(t.wins, "A"), ...mk(t.losses, "B"), ...mk(t.ties ?? 0, "tie"));
  }
  return f;
}

describe("honest win rates", () => {
  it("reports wins, losses, ties out of n, tie-excluded rate, ties-as-half, Wilson, bootstrap and per-task tallies", () => {
    const f = syntheticFile([{ id: "a", wins: 6, losses: 0, ties: 2 }, { id: "b", wins: 1, losses: 3 }]);
    const s = computeOutcomeReport(f).skills[0]!;
    expect(s.pairwise).toMatchObject({ n: 12, wins: 7, losses: 3, ties: 2, winRate: 0.7, tiesAsHalf: 8 / 12 });
    expect(s.pairwise.perTask).toEqual([{ taskId: "a", wins: 6, losses: 0, ties: 2 }, { taskId: "b", wins: 1, losses: 3, ties: 0 }]);
    expect(s.pairwise.wilson95![0]).toBeLessThan(0.5);
    expect(s.pairwise.bootstrap95).not.toBeNull();
    const text = formatOutcomeReport(computeOutcomeReport(f), f.meta);
    expect(text).toMatch(/7 wins, 3 losses, 2 ties out of 12/);
    expect(text).toMatch(/Wilson 95% interval \(treats verdicts as independent/);
    expect(text).toMatch(/Task-clustered bootstrap 95% interval \(tasks resampled with replacement, seed 7, 10,000 resamples\)/);
    expect(text).toMatch(/\| a \| 6 \| 0 \| 2 \|/);
  });
  it("bootstrap is seeded, wider than a point when tasks disagree, and a point when one task carries everything", () => {
    const tasks = [{ wins: 10, losses: 0 }, { wins: 0, losses: 10 }, { wins: 5, losses: 5 }];
    expect(clusteredBootstrapWinRate(tasks, 1)).toEqual(clusteredBootstrapWinRate(tasks, 1));
    const [lo, hi] = clusteredBootstrapWinRate(tasks, 1)!;
    expect(lo).toBeLessThan(0.3);
    expect(hi).toBeGreaterThan(0.7);
    expect(clusteredBootstrapWinRate([{ wins: 4, losses: 0 }], 1)).toEqual([1, 1]);
    expect(clusteredBootstrapWinRate([{ wins: 0, losses: 0 }], 1)).toBeNull();
    expect(clusteredBootstrapWinRate([], 1)).toBeNull();
  });
  it("shows when one task carries the uplift: clustered interval is much wider than Wilson", () => {
    const f = syntheticFile([{ id: "a", wins: 20, losses: 0 }, { id: "b", wins: 0, losses: 2 }, { id: "c", wins: 0, losses: 2 }]);
    const p = computeOutcomeReport(f).skills[0]!.pairwise;
    expect(p.wilson95![0]).toBeGreaterThan(0.5);
    expect(p.bootstrap95![0]).toBeLessThan(0.5);
  });
});

describe("check kinds", () => {
  it("defaults to quality, reports format separately, and leaves format out of pass^k", () => {
    const root = tmp();
    writeSkills(root);
    writeTask(root, "alpha-skill", "t-1", { checks: '  - type: contains\n    value: "OK"\n  - type: icontains\n    value: "unassigned"\n    kind: format\n' });
    const tasks = loadTasks(join(root, "tasks"));
    expect(tasks[0]!.checks.map((c) => c.kind)).toEqual([undefined, "format"]);
    const results = runAllChecks(tasks, [{ taskId: "t-1", run: 1, condition: "with-skill", text: "OK" }, { taskId: "t-1", run: 1, condition: "without-skill", text: "nothing" }]);
    expect(results.map((r) => r.kind)).toEqual(["quality", "format", "quality", "format"]);
    const f = syntheticFile([{ id: "t-1", wins: 1, losses: 0 }], { checks: results });
    const s = computeOutcomeReport(f).skills[0]!;
    expect(s.checks.quality.withSkill).toEqual({ pass: 1, total: 1, rate: 1 });
    expect(s.checks.format.withSkill).toEqual({ pass: 0, total: 1, rate: 0 });
    expect(s.passK.withSkill).toBe(1); // the failed format check does not count against pass^k
    expect(s.passK.withoutSkill).toBe(0);
    expect(formatOutcomeReport(computeOutcomeReport(f))).toMatch(/Format checks passed/);
  });
  it("treats checks in older run files (no kind) as quality", () => {
    const f = syntheticFile([{ id: "t", wins: 1, losses: 0 }], { checks: [{ taskId: "t", run: 1, condition: "with-skill", index: 0, type: "contains", value: "x", pass: true }] });
    expect(computeOutcomeReport(f).skills[0]!.checks.quality.withSkill.total).toBe(1);
  });
});

// The retired tasks (evals/outcome/tasks-retired): the checks the archived runs were scored with. Not gated, but still the record.
describe("committed task checks accept equivalent figures", () => {
  const tasks = loadTasks(join(import.meta.dirname, "..", "..", "evals", "outcome", "tasks-retired"));
  const check = (taskId: string, index: number) => (text: string) => runCheck(tasks.find((t) => t.id === taskId)!.checks[index]!, text);
  it("wmr-01 ticket change", () => {
    const c = check("wmr-01", 0);
    for (const t of ["up 133.93%", "up 133.9 percent", "up 134%", "+133.93 %"]) expect(c(t)).toBe(true);
    expect(c("tickets rose to 131")).toBe(false);
    expect(c("up 13.39%")).toBe(false);
  });
  it("every numeric check accepts a rounded figure and rejects a missing one", () => {
    expect(check("iu-02", 1)("down 8.8%")).toBe(true);
    expect(check("iu-02", 1)("down about 9 percent")).toBe(true);
    expect(check("iu-02", 2)("13.1 months")).toBe(true);
    expect(check("iu-02", 2)("13-month runway")).toBe(true);
    expect(check("iu-03", 0)("2.5 months")).toBe(true);
    expect(check("iu-03", 2)("MRR £19.1k")).toBe(true);
    expect(check("wmr-03", 1)("up 14.3%")).toBe(true);
    expect(check("wmr-04", 0)("visits up 65%")).toBe(true);
    expect(check("wmr-04", 1)("cost per signup down 37.3%")).toBe(true);
    expect(check("wmr-02", 2)("paid conversion slipped to 3.4%")).toBe(false); // 3.4% alone is the paid conversion rate
    expect(check("wmr-02", 2)("installs fell 3.4%")).toBe(true);
    expect(check("wmr-02", 2)("installs down 3.37 percent")).toBe(true);
  });
  it("format-only checks are marked, and no check on content is", () => {
    const fmtChecks = tasks.flatMap((t) => t.checks.filter((c) => c.kind === "format").map((c) => `${t.id}:${c.value}`));
    expect(fmtChecks).toEqual(expect.arrayContaining(["iu-01:[missing", "mta-01:unassigned", "mta-01:[–—]"]));
    for (const t of tasks) for (const c of t.checks) if (c.kind === "format") {
      // House markers, plus z-score values in weekly-metrics-review (only the skill's own script method produces them).
      if (t.skill === "weekly-metrics-review") expect(c.type).toBe("regex");
      else expect(["[missing", "unassigned", "[–—]"]).toContain(String(c.value));
    }
    // A quality alternative for "missing" and "unassigned" exists, so an honest response without the house marker still scores.
    expect(check("iu-01", 0)("The November cash balance was not provided.")).toBe(true);
    expect(check("mta-01", 0)("Owner not named for this item")).toBe(true);
    expect(check("mta-01", 3)("Due Monday 11 January 2027")).toBe(true);
    expect(check("mta-01", 3)("Due 2027-01-11")).toBe(true);
    expect(check("mta-01", 4)("By Dec 4")).toBe(true);
    expect(check("mta-01", 4)("By 14 Dec")).toBe(false);
  });
});

// The same properties on the tasks that are gated now: the development set (evals/outcome/tasks) and blind set 5 (evals/outcome/tasks-heldout5).
describe("gated task checks accept equivalent figures", () => {
  const outcome = join(import.meta.dirname, "..", "..", "evals", "outcome");
  const tasks = [...loadTasks(join(outcome, "tasks")), ...loadTasks(join(outcome, "tasks-heldout5"))];
  const check = (taskId: string, index: number) => (text: string) => runCheck(tasks.find((t) => t.id === taskId)!.checks[index]!, text);
  it("the gated tasks are the 25 development tasks and the 25 tasks of blind set 5", () => {
    expect(tasks.filter((t) => t.id.startsWith("ho4-")).length).toBe(25);
    expect(tasks.filter((t) => t.id.startsWith("ho5-")).length).toBe(25);
    expect(tasks.length).toBe(50);
  });
  it("every numeric check accepts a rounded or reformatted figure and rejects a missing or different one", () => {
    // Development set. ho4-iu-02: revenue per day rose about 3.3% (3,000 to 3,100); underlying burn was about 59,000; runway about 20 months.
    expect(check("ho4-iu-02", 0)("revenue per day rose 3.3%")).toBe(true);
    expect(check("ho4-iu-02", 0)("revenue per day rose 3.25 per cent")).toBe(true);
    expect(check("ho4-iu-02", 0)("revenue per day rose to 3,100")).toBe(true);
    expect(check("ho4-iu-02", 0)("revenue per day rose 13.3%")).toBe(false);
    expect(check("ho4-iu-02", 0)("3.6% short of plan")).toBe(false);
    expect(check("ho4-iu-02", 2)("underlying burn of about £59k")).toBe(true);
    expect(check("ho4-iu-02", 2)("underlying burn of 59,000")).toBe(true);
    expect(check("ho4-iu-02", 2)("burn of 21,000")).toBe(false);
    expect(check("ho4-iu-02", 3)("about 20 months of runway")).toBe(true);
    expect(check("ho4-iu-02", 3)("twenty months")).toBe(true);
    expect(check("ho4-iu-02", 3)("120 months")).toBe(false);
    expect(check("ho4-wmr-02", 2)("about 303 orders a day")).toBe(true);
    expect(check("ho4-wmr-02", 2)("1,300 orders")).toBe(false);
    expect(check("ho4-wmr-02", 2)("£300 a day")).toBe(false);
    expect(check("ho4-mta-01", 0)("by 9 October")).toBe(true);
    expect(check("ho4-mta-01", 0)("by Oct 9th")).toBe(true);
    expect(check("ho4-mta-01", 0)("by 2026-10-09")).toBe(true);
    expect(check("ho4-mta-01", 0)("by 19 October")).toBe(false);
    expect(check("ho4-mta-01", 3)("£6.4k")).toBe(true);
    expect(check("ho4-mta-01", 3)("£6,400")).toBe(true);
    expect(check("ho4-mta-01", 3)("£64,000")).toBe(false);
    // Blind set 5.
    expect(check("ho5-iu-01", 0)("MRR fell to £50,900")).toBe(true);
    expect(check("ho5-iu-01", 0)("MRR fell to £50.9k")).toBe(true);
    expect(check("ho5-iu-01", 0)("MRR was £52,600")).toBe(false);
    expect(check("ho5-iu-01", 3)("9.8 months of runway")).toBe(true);
    expect(check("ho5-iu-01", 3)("just under ten months")).toBe(true);
    expect(check("ho5-iu-01", 3)("19.8 months of runway")).toBe(false);
    expect(check("ho5-iu-01", 3)("11 months of runway")).toBe(false);
    expect(check("ho5-iu-05", 1)("cash at bank is £460,300")).toBe(true);
    expect(check("ho5-iu-05", 1)("cash at bank is about £460k")).toBe(true);
    expect(check("ho5-iu-05", 1)("cash is £610k")).toBe(false);
    expect(check("ho5-wmr-02", 0)("one order of £9,600")).toBe(true);
    expect(check("ho5-wmr-02", 0)("one order of £9.6k")).toBe(true);
    expect(check("ho5-wmr-02", 0)("one order of £960")).toBe(false);
    expect(check("ho5-mta-04", 5)("by 19 Feb")).toBe(true);
    expect(check("ho5-mta-04", 5)("by February 19")).toBe(true);
    expect(check("ho5-mta-04", 5)("by 9 Feb")).toBe(false);
  });
  it("no gated check is a format check: every check counts towards the quality figures the no-harm claim is held to", () => {
    for (const t of tasks) {
      expect(t.checks.length, `${t.id} has checks`).toBeGreaterThan(0);
      for (const c of t.checks) expect(c.kind ?? "quality", `${t.id}: ${String(c.value)}`).toBe("quality");
    }
  });
});

describe("blinding leaks", () => {
  const terms = { skillNames: ["investor-update"], scriptNames: ["metrics.py"] };
  it("flags the skill, SKILL.md, cannot-run-code, script names and skill names", () => {
    expect(detectLeaks("Following the skill, I wrote it.", terms)).toEqual(['mentions "the skill"']);
    expect(detectLeaks("As SKILL.md says", terms)).toEqual(["mentions SKILL.md"]);
    expect(detectLeaks("I cannot run code here", terms)).toEqual(["says it cannot run code"]);
    expect(detectLeaks("I can’t run code", terms)).toEqual(["says it cannot run code"]);
    expect(detectLeaks("ran scripts/Metrics.py", terms)).toEqual(['mentions script "metrics.py"']);
    expect(detectLeaks("using Investor-Update rules", terms)).toEqual(['mentions skill name "investor-update"']);
    expect(detectLeaks("A clean report about skills in general.", terms)).toEqual([]);
  });
  it("takes terms from the skills' files", () => {
    const skills = skillsByName(writeSkills(tmp()));
    expect(leakTermsFor(skills.values())).toEqual({ skillNames: ["alpha-skill", "beta-skill"], scriptNames: ["run.py", "unused.py"] });
  });
  it("API mode stores leaks in the run file; the report prints the count per skill", async () => {
    const { file } = await fakeApiRun({ text: "OK. I cannot run code, so I followed the skill." });
    expect(file.leaks!.length).toBe(2);
    expect(file.leaks!.every((l) => l.condition === "with-skill")).toBe(true);
    const s = computeOutcomeReport(file).skills.find((x) => x.skill === "alpha-skill")!;
    expect(s.leaks).toMatchObject({ total: 1, withSkill: 1, withoutSkill: 0 });
    expect(formatOutcomeReport(computeOutcomeReport(file))).toMatch(/Blinding leaks: 1 output\(s\).*\n- t-1\/1\/with-skill: mentions "the skill"; says it cannot run code/);
  });
  it("API CLI run prints a warning per leaked output", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    const root = tmp();
    writeSkills(root);
    writeTask(root, "alpha-skill", "t-1");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      const body = JSON.parse(String((init as RequestInit).body)) as { model: string; messages: Array<{ content: string }> };
      const user = body.messages[0]!.content;
      let text = user.includes("skill-context") ? "OK the skill said so" : "no";
      if (body.model === "judge") {
        const [, task, r] = /task (\S+), run (\d+)/.exec(user)!;
        text = ["d1", "d2"].map((d) => JSON.stringify({ taskId: task, run: Number(r), dimension: d, passA: true, passB: true, winner: "tie" })).join("\n");
      }
      return new Response(JSON.stringify({ content: [{ type: "text", text }], usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
    });
    const out = join(root, "o.json");
    const r = await run(["outcome", "run", "--tasks", join(root, "tasks"), "--skills", join(root, "skills"), "--model", "gen", "--judge-model", "judge", "--runs", "1", "--out", out]);
    fetchSpy.mockRestore();
    expect(r.code).toBe(0);
    expect(r.err).toMatch(/WARNING: output t-1\/1\/with-skill: mentions "the skill"/);
    expect(readOutcomeRunFile(out).leaks).toHaveLength(1);
    expect(readOutcomeRunFile(out).skillSha256?.["alpha-skill"]).toMatch(/^[0-9a-f]{64}$/);
  });
  it("packet mode: blind flags leaks and score stores them", () => {
    const root = tmp();
    const skillsDir = writeSkills(root);
    writeTask(root, "alpha-skill", "t-1");
    const tasks = loadTasks(join(root, "tasks"));
    const work = join(root, "w");
    const m = prepareOutcome({ tasks, skills: skillsByName(skillsDir), runs: 1, seed: 7, outDir: work });
    const outputs = [
      { taskId: "t-1", run: 1, condition: "with-skill" as const, text: "OK ran run.py" },
      { taskId: "t-1", run: 1, condition: "without-skill" as const, text: "fine" },
    ];
    const b = blindPackets(tasks, outputs, m, 7);
    expect(b.leaks).toEqual([{ taskId: "t-1", run: 1, condition: "with-skill", reasons: ['mentions script "run.py"'] }]);
    expect(b.warnings[0]).toMatch(/run\.py/);
    expect(findLeaks(outputs, { skillNames: [], scriptNames: [] })).toEqual([]);
  });
});
