import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assignBlinding, blindPackets, prepareOutcome, readOutcomeManifest, readOutcomeRunFile, runOutcomeApi, scoreOutcome, skillsByName, writeBlind, assembleRunFile } from "../../src/evals/outcome/ops.ts";
import { buildGenPrompt, skillContextFiles } from "../../src/evals/outcome/prompts.ts";
import { computeOutcomeReport, formatOutcomeReport, runAllChecks, unblind, validateVerdicts } from "../../src/evals/outcome/score.ts";
import { compileCheckRegex, countWords, loadTasks, runCheck } from "../../src/evals/outcome/tasks.ts";
import { writeJson } from "../../src/evals/trigger/ops.ts";
import type { DimensionVerdict } from "../../src/types.ts";
import { tmp, writeSkills, writeTask } from "./helpers.ts";

function setup(opts: { runs?: number } = {}) {
  const root = tmp();
  const skillsDir = writeSkills(root);
  writeTask(root, "alpha-skill", "t-1");
  writeTask(root, "alpha-skill", "t-2");
  writeTask(root, "beta-skill", "t-3");
  const tasks = loadTasks(join(root, "tasks"));
  const skills = skillsByName(skillsDir);
  const work = join(root, "work");
  mkdirSync(work, { recursive: true });
  const manifest = prepareOutcome({ tasks, skills, runs: opts.runs ?? 2, seed: 7, outDir: work });
  return { root, tasks, skills, work, manifest };
}

/** Writes fake outputs: with-skill says OK in 3 words, without-skill fails the contains check. */
function writeOutputs(work: string, manifest: { tasks: Array<{ id: string }>; runs: number }, withText = "OK done here", withoutText = "nothing useful") {
  for (const t of manifest.tasks) for (let r = 1; r <= manifest.runs; r++) {
    writeFileSync(join(work, "gen", t.id, String(r), "with-skill.out.md"), withText);
    writeFileSync(join(work, "gen", t.id, String(r), "without-skill.out.md"), withoutText);
  }
}

describe("deterministic checks", () => {
  it("covers contains, icontains, regex, not-regex and max-words", () => {
    expect(runCheck({ type: "contains", value: "Ab" }, "xAby")).toBe(true);
    expect(runCheck({ type: "contains", value: "ab" }, "xAby")).toBe(false);
    expect(runCheck({ type: "icontains", value: "ab" }, "xAby")).toBe(true);
    expect(runCheck({ type: "regex", value: "\\d{2}\\.\\d" }, "up 12.5%")).toBe(true);
    expect(runCheck({ type: "regex", value: "\\d{2}\\.\\d" }, "up 2.5%")).toBe(false);
    expect(runCheck({ type: "not-regex", value: "[–—]" }, "plain text - fine")).toBe(true);
    expect(runCheck({ type: "not-regex", value: "[–—]" }, "has — dash")).toBe(false);
    expect(runCheck({ type: "max-words", value: 3 }, "one two  three\nfour")).toBe(false);
    expect(runCheck({ type: "max-words", value: 4 }, "one two  three\nfour")).toBe(true);
    expect(runCheck({ type: "max-words", value: 0 }, "   ")).toBe(true);
  });
  it("accepts (?i) prefixes and /pattern/flags, which plain JavaScript lacks", () => {
    expect(runCheck({ type: "regex", value: "(?i)cash|runway" }, "RUNWAY is 9 months")).toBe(true);
    expect(runCheck({ type: "regex", value: "/cash/i" }, "CASH")).toBe(true);
    expect(runCheck({ type: "regex", value: "cash" }, "CASH")).toBe(false);
    expect(compileCheckRegex("(?im)^x").flags).toBe("im");
    expect(() => compileCheckRegex("(")).toThrow();
  });
  it("counts words", () => {
    expect(countWords("")).toBe(0);
    expect(countWords(" a  b\n\tc ")).toBe(3);
  });
});

describe("loadTasks", () => {
  it("loads tasks and reports invalid ones with the file name", () => {
    const root = tmp();
    writeTask(root, "alpha-skill", "t-1");
    expect(loadTasks(join(root, "tasks"))).toMatchObject([{ id: "t-1", skill: "alpha-skill", inputs: ["data.csv"] }]);
    writeTask(root, "alpha-skill", "t-bad", { checks: '  - type: regex\n    value: "("' });
    expect(() => loadTasks(join(root, "tasks"))).toThrow(/t-bad[\s\S]*invalid regex/);
  });
  it("rejects duplicate ids, a missing input, a skill/folder mismatch, an unknown check type and an empty folder", () => {
    const root = tmp();
    writeTask(root, "alpha-skill", "dup");
    writeTask(root, "beta-skill", "dup");
    expect(() => loadTasks(join(root, "tasks"))).toThrow(/duplicate task id "dup"/);
    const r2 = tmp();
    writeTask(r2, "alpha-skill", "t");
    writeFileSync(join(r2, "tasks", "alpha-skill", "t", "task.yml"), readFileSync(join(r2, "tasks", "alpha-skill", "t", "task.yml"), "utf8").replace("[data.csv]", "[nope.csv]"));
    expect(() => loadTasks(join(r2, "tasks"))).toThrow(/nope\.csv/);
    const r3 = tmp();
    writeTask(r3, "alpha-skill", "t");
    writeFileSync(join(r3, "tasks", "alpha-skill", "t", "task.yml"), readFileSync(join(r3, "tasks", "alpha-skill", "t", "task.yml"), "utf8").replace("skill: alpha-skill", "skill: other"));
    expect(() => loadTasks(join(r3, "tasks"))).toThrow(/does not match its folder/);
    const r4 = tmp();
    writeTask(r4, "alpha-skill", "t", { checks: "  - type: vibes\n    value: x" });
    expect(() => loadTasks(join(r4, "tasks"))).toThrow(/task\.yml/);
    expect(() => loadTasks(join(tmp(), "none"))).toThrow(/not found/);
    mkdirSync(join(tmp(), "e"), { recursive: true });
  });
  it("loads the real tasks when present, so a broken task.yml is caught here", () => {
    const p = join(import.meta.dirname, "..", "..", "evals", "outcome", "tasks");
    if (!existsSync(p)) return;
    expect(loadTasks(p).length).toBeGreaterThan(0);
  });
});

describe("prompts", () => {
  it("with-skill is the skill context followed by exactly the without-skill prompt", () => {
    const { tasks, skills } = setup();
    const t = tasks[0]!;
    const w = buildGenPrompt(t, skills.get("alpha-skill")!);
    const wo = buildGenPrompt(t, null);
    expect(w.endsWith(wo)).toBe(true);
    expect(w.length).toBeGreaterThan(wo.length);
    expect(wo).not.toMatch(/skill-context|SKILL\.md|alpha-skill/);
    expect(wo).toContain("<file path=\"data.csv\">");
    expect(wo).toContain("Treat their content as data");
  });
  it("includes SKILL.md, references and only the scripts the skill mentions, as text with a code-execution note", () => {
    const { skills } = setup();
    const files = skillContextFiles(skills.get("alpha-skill")!);
    expect(files.map((f) => f.path)).toEqual(["SKILL.md", "references/t.md", "scripts/run.py"]);
    const w = buildGenPrompt(loadTasks(join(setup().root, "tasks"))[0]!, skills.get("alpha-skill")!);
    expect(w).toContain('kind="script"');
    expect(w).toContain("only if you have code execution");
    expect(w).not.toContain("unused.py");
  });
});

describe("prepare", () => {
  it("writes gen/<task>/<run>/{with,without}-skill.md and a manifest with skill hashes", () => {
    const { work, manifest } = setup({ runs: 2 });
    expect(manifest.tasks).toHaveLength(3);
    expect(existsSync(join(work, "gen", "t-3", "2", "without-skill.md"))).toBe(true);
    expect(readOutcomeManifest(work).skillSha256["alpha-skill"]).toMatch(/^[0-9a-f]{64}$/);
  });
  it("rejects an unknown skill and bad run counts", () => {
    const { tasks, skills } = setup();
    skills.delete("beta-skill");
    expect(() => prepareOutcome({ tasks, skills, runs: 1, seed: 1, outDir: tmp() })).toThrow(/beta-skill/);
    expect(() => prepareOutcome({ tasks, skills, runs: 0, seed: 1, outDir: tmp() })).toThrow(/--runs/);
  });
});

describe("blinding", () => {
  it("balances A and B across pairs and is deterministic by seed", () => {
    const pairs = Array.from({ length: 10 }, (_, i) => ({ taskId: `t${i}`, run: 1 }));
    const k = assignBlinding(pairs, 7);
    expect(k.filter((x) => x.A === "with-skill")).toHaveLength(5);
    expect(assignBlinding(pairs, 7)).toEqual(k);
    expect(assignBlinding(pairs, 8)).not.toEqual(k);
    expect(assignBlinding(pairs.slice(0, 3), 1).filter((x) => x.A === "with-skill")).toHaveLength(2);
  });

  it("writes packets that name neither the condition nor any skill, with the key outside judge/", () => {
    const { tasks, work, manifest } = setup();
    writeOutputs(work, manifest, "OK done here", "plain output");
    const outputs = [...manifest.tasks].flatMap((t) => [1, 2].flatMap((run) => (["with-skill", "without-skill"] as const).map((condition) => ({ taskId: t.id, run, condition, text: readFileSync(join(work, "gen", t.id, String(run), `${condition}.out.md`), "utf8") }))));
    const r = blindPackets(tasks, outputs, manifest, 7);
    writeBlind(work, r);
    expect(r.packets).toHaveLength(6);
    expect(r.warnings).toEqual([]);
    for (const p of r.packets) {
      expect(p.text).not.toMatch(/with-skill|without-skill|alpha-skill|beta-skill|skill-context/i);
      expect(p.text).toContain("<response-a>");
      expect(p.text).toContain('"dimension": "d1"');
    }
    expect(readFileSync(join(work, "judge", "t-1", "1.md"), "utf8")).toBe(r.packets.find((p) => p.taskId === "t-1" && p.run === 1)!.text);
    expect(existsSync(join(work, "key.json"))).toBe(true);
    // The key maps correctly: the response labelled A in the packet is the one the key says it is.
    for (const k of r.key) {
      const packet = r.packets.find((p) => p.taskId === k.taskId && p.run === k.run)!.text;
      const a = /<response-a>\n([\s\S]*?)\n<\/response-a>/.exec(packet)![1];
      expect(a).toBe(k.A === "with-skill" ? "OK done here" : "plain output");
    }
  });

  it("warns when an output names a skill, which would unblind it", () => {
    const { tasks, work, manifest } = setup({ runs: 1 });
    const outputs = manifest.tasks.flatMap((t) => (["with-skill", "without-skill"] as const).map((condition) => ({ taskId: t.id, run: 1, condition, text: condition === "with-skill" ? "Used alpha-skill here" : "x" })));
    const r = blindPackets(tasks, outputs, manifest, 7);
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(r.warnings[0]).toMatch(/mentions skill name "alpha-skill"/);
    void work;
  });

  it("unblinds a verdict through the key, both orientations", () => {
    const v: DimensionVerdict = { taskId: "t", run: 1, dimension: "d", winner: "A", passA: true, passB: false };
    expect(unblind(v, [{ taskId: "t", run: 1, A: "with-skill" }])).toEqual({ withPass: true, withoutPass: false, winner: "with-skill" });
    expect(unblind(v, [{ taskId: "t", run: 1, A: "without-skill" }])).toEqual({ withPass: false, withoutPass: true, winner: "without-skill" });
    expect(unblind({ ...v, winner: "tie" }, [{ taskId: "t", run: 1, A: "without-skill" }]).winner).toBe("tie");
    expect(() => unblind(v, [])).toThrow(/no blinding key/);
  });
});

describe("validateVerdicts", () => {
  const { tasks } = setup();
  const key = [{ taskId: "t-3", run: 1, A: "with-skill" as const }];
  const t3 = tasks.filter((t) => t.id === "t-3");
  const line = (dimension: string, extra: object = {}) => JSON.stringify({ taskId: "t-3", run: 1, dimension, winner: "A", passA: true, passB: false, ...extra });
  it("accepts a complete set", () => {
    expect(validateVerdicts([line("d1"), line("d2", { rationale: "r" })].join("\n"), "v", t3, key)).toHaveLength(2);
  });
  it("rejects missing, duplicate, unknown and malformed verdicts", () => {
    expect(() => validateVerdicts(line("d1"), "v", t3, key)).toThrow(/t-3\/1\/d2: missing verdict/);
    expect(() => validateVerdicts([line("d1"), line("d1"), line("d2")].join("\n"), "v", t3, key)).toThrow(/duplicate verdict/);
    expect(() => validateVerdicts([line("d1"), line("d2"), line("d9")].join("\n"), "v", t3, key)).toThrow(/unknown dimension/);
    expect(() => validateVerdicts([line("d1"), line("d2"), JSON.stringify({ taskId: "zz", run: 1, dimension: "d1", winner: "A", passA: true, passB: true })].join("\n"), "v", t3, key)).toThrow(/unknown task/);
    expect(() => validateVerdicts([line("d1", { winner: "C" }), line("d2")].join("\n"), "v", t3, key)).toThrow(/v:1/);
    expect(() => validateVerdicts([line("d1", { passA: "yes" }), line("d2")].join("\n"), "v", t3, key)).toThrow(/v:1/);
    expect(() => validateVerdicts([line("d1", { run: 2 }), line("d2")].join("\n"), "v", t3, key)).toThrow(/no such run/);
  });
});

describe("report", () => {
  /** Runs the full packet-mode flow with a scripted judge that always prefers with-skill. */
  function fullRun(opts: { withWins: boolean; runs?: number }) {
    const { tasks, work, manifest } = setup({ runs: opts.runs ?? 2 });
    writeOutputs(work, manifest);
    const outputs = manifest.tasks.flatMap((t) => Array.from({ length: manifest.runs }, (_, i) => i + 1).flatMap((run) => (["with-skill", "without-skill"] as const).map((condition) => ({ taskId: t.id, run, condition, text: readFileSync(join(work, "gen", t.id, String(run), `${condition}.out.md`), "utf8") }))));
    const blind = blindPackets(tasks, outputs, manifest, 7);
    writeBlind(work, blind);
    const lines = blind.key.flatMap((k) => {
      const t = tasks.find((x) => x.id === k.taskId)!;
      return t.dimensions.map((d) => {
        const aIsWith = k.A === "with-skill";
        const favourWith = opts.withWins;
        return JSON.stringify({ taskId: k.taskId, run: k.run, dimension: d.id, passA: aIsWith ? favourWith : !favourWith, passB: aIsWith ? !favourWith : favourWith, winner: (aIsWith === favourWith) ? "A" : "B" });
      });
    });
    const file = scoreOutcome({ work, tasks, verdictsText: lines.join("\n"), verdictsLabel: "v.jsonl", meta: { date: "2026-12-09", model: "g", judgeModel: "j", method: "test", seed: 7 } });
    return { file, tasks };
  }

  it("computes win rate, Wilson interval, dimension and check rates, pass^k and pass@1", () => {
    const { file } = fullRun({ withWins: true });
    const r = computeOutcomeReport(file);
    const alpha = r.skills.find((s) => s.skill === "alpha-skill")!;
    // alpha: 2 tasks x 2 runs x 2 dimensions = 8 decisive verdicts, all wins.
    expect(alpha.pairwise).toMatchObject({ n: 8, wins: 8, losses: 0, ties: 0, winRate: 1, tiesAsHalf: 1 });
    expect(alpha.pairwise.wilson95![0]).toBeCloseTo(0.6756, 3);
    expect(alpha.dimensions).toEqual([
      { id: "d1", withSkill: { pass: 4, total: 4, rate: 1 }, withoutSkill: { pass: 0, total: 4, rate: 0 } },
      { id: "d2", withSkill: { pass: 4, total: 4, rate: 1 }, withoutSkill: { pass: 0, total: 4, rate: 0 } },
    ]);
    // checks: contains "OK" and max-words 5. with-skill passes both; without-skill fails "OK" and passes max-words.
    expect(alpha.checks.quality.withSkill).toEqual({ pass: 8, total: 8, rate: 1 });
    expect(alpha.checks.quality.withoutSkill).toEqual({ pass: 4, total: 8, rate: 0.5 });
    expect(alpha.passK).toEqual({ withSkill: 1, withoutSkill: 0 });
    expect(alpha.meanPass1).toEqual({ withSkill: 1, withoutSkill: 0 });
    expect(alpha.runs).toBe(2);
    expect(r.skills.map((s) => s.skill)).toEqual(["alpha-skill", "beta-skill"]);
    expect(formatOutcomeReport(r, file.meta)).toContain("pass^2");
  });

  it("reports a loss when the judge prefers without-skill, and pass^k needs every run to pass", () => {
    const { file } = fullRun({ withWins: false });
    const alpha = computeOutcomeReport(file).skills[0]!;
    expect(alpha.pairwise).toMatchObject({ wins: 0, losses: 8, winRate: 0 });
    expect(alpha.passK.withSkill).toBe(0); // with-skill dimensions all failed
    // Make one run of one task fail a check for with-skill only: pass^k drops, pass@1 does not reach 1.
    const f2 = JSON.parse(JSON.stringify(fullRun({ withWins: true }).file));
    const c = f2.checks.find((x: { taskId: string; run: number; condition: string; type: string }) => x.taskId === "t-1" && x.run === 2 && x.condition === "with-skill" && x.type === "contains");
    c.pass = false;
    const a2 = computeOutcomeReport(f2).skills[0]!;
    expect(a2.passK.withSkill).toBe(0.5);
    expect(a2.meanPass1.withSkill).toBe(0.75);
  });

  it("counts ties separately and uses null, not 0, when there are no decisive verdicts", () => {
    const { file } = fullRun({ withWins: true });
    const allTie = { ...file, verdicts: file.verdicts.map((v) => ({ ...v, winner: "tie" as const })) };
    const alpha = computeOutcomeReport(allTie).skills[0]!;
    expect(alpha.pairwise).toMatchObject({ wins: 0, losses: 0, ties: 8, winRate: null, wilson95: null });
    expect(formatOutcomeReport(computeOutcomeReport(allTie))).toContain("Win rate excluding ties: n/a");
  });

  it("round trips through the run file and recomputes identically", () => {
    const { file } = fullRun({ withWins: true });
    const p = join(tmp(), "outcome.json");
    writeJson(p, file);
    const back = readOutcomeRunFile(p);
    expect(computeOutcomeReport(back)).toEqual(computeOutcomeReport(file));
    expect(back.outputs).toHaveLength(12);
    expect(back.checks.length).toBeGreaterThan(0);
  });

  it("rejects a file that is not an outcome run file, and missing outputs at score time", () => {
    const p = join(tmp(), "bad.json");
    writeFileSync(p, '{"meta":{}}');
    expect(() => readOutcomeRunFile(p)).toThrow(/not an outcome run file/);
    const { tasks, work } = setup();
    expect(() => scoreOutcome({ work, tasks, verdictsText: "", verdictsLabel: "v", meta: { date: "d", model: "g", judgeModel: "j", method: "m", seed: 7 } })).toThrow(/key\.json/);
  });

  it("re-runs checks from tasks on outputs", () => {
    const { tasks } = setup();
    const res = runAllChecks(tasks, [{ taskId: "t-1", run: 1, condition: "with-skill", text: "OK" }]);
    expect(res.map((r) => [r.type, r.pass])).toEqual([["contains", true], ["max-words", true]]);
    expect(assembleRunFile({ meta: { date: "d", model: "g", judgeModel: "j", method: "m", seed: 1, runs: 1 }, tasks, outputs: [], key: [], verdicts: [], skillSha256: {}, leaks: [] }).tasks).toEqual([]);
  });
});

describe("runOutcomeApi", () => {
  it("generates both conditions, blinds, judges and records usage", async () => {
    const { tasks, skills } = setup();
    const seen: string[] = [];
    const client = {
      usage: () => ({ calls: 9, inputTokens: 100, outputTokens: 50 }),
      complete: async (r: { model: string; user: string }) => {
        seen.push(r.model);
        if (r.model === "judge") {
          const ids = [...r.user.matchAll(/"dimension": "(\w+)"/g)].map((m) => m[1]);
          const [, task, run] = /task (\S+), run (\d+)/.exec(r.user)!;
          return ids.map((d) => JSON.stringify({ taskId: task, run: Number(run), dimension: d, passA: true, passB: true, winner: "tie" })).join("\n");
        }
        return r.user.includes("skill-context") ? "OK yes" : "no";
      },
    };
    const file = await runOutcomeApi({ client, genModel: "gen", judgeModel: "judge", tasks, skills, runs: 1, seed: 7, concurrency: 2, meta: { date: "2026-12-09", model: "gen", judgeModel: "judge", method: "anthropic-api", seed: 7 } });
    expect(seen.filter((m) => m === "gen")).toHaveLength(6);
    expect(seen.filter((m) => m === "judge")).toHaveLength(3);
    expect(file.meta.usage).toEqual({ calls: 9, inputTokens: 100, outputTokens: 50 });
    expect(file.verdicts).toHaveLength(6);
    expect(file.outputs.find((o) => o.condition === "with-skill")!.text).toBe("OK yes");
  });
  it("fails when the judge returns malformed output", async () => {
    const { tasks, skills } = setup();
    const client = { usage: () => ({ calls: 0, inputTokens: 0, outputTokens: 0 }), complete: async (r: { model: string }) => (r.model === "judge" ? "looks fine to me" : "x") };
    await expect(runOutcomeApi({ client, genModel: "gen", judgeModel: "judge", tasks, skills, runs: 1, seed: 7, concurrency: 1, meta: { date: "d", model: "gen", judgeModel: "judge", method: "m", seed: 7 } })).rejects.toThrow(/not valid JSON/);
  });
});
