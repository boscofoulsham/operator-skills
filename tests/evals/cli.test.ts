import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { evalsCommand } from "../../src/evals/cli.ts";
import { taskBodyHashes } from "../../src/evals/inputs.ts";
import { loadTasks } from "../../src/evals/outcome/tasks.ts";
import { opaqueId } from "../../src/evals/trigger/ops.ts";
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

describe("evalsCommand", () => {
  it("outcome recheck re-runs deterministic checks on stored outputs and leaves outputs and verdicts alone", async () => {
    const dir = tmp();
    // A frozen one-task copy of a real run file, so this test does not depend on which runs are committed.
    const src = join(import.meta.dirname, "fixtures", "outcome-run.json");
    const runPath = join(dir, "run.json");
    const original = JSON.parse(readFileSync(src, "utf8")) as { outputs: unknown[]; verdicts: unknown[]; checks: { kind?: string }[] };
    // Pretend the run was scored with no checks at all.
    // The frozen file is a run of iu-01, one of the retired tasks, so the task is read from evals/outcome/tasks-retired.
    const tasksDir = join(import.meta.dirname, "..", "..", "evals", "outcome", "tasks-retired");
    // The frozen file predates body hashes; give it the current ones, as a run made today would record.
    const bodies = taskBodyHashes(loadTasks(tasksDir).filter((t) => t.id === "iu-01"));
    expect(Object.keys(bodies)).toEqual(["iu-01"]);
    writeFileSync(runPath, JSON.stringify({ ...original, checks: [], taskBodySha256: bodies }));
    const r = await run(["outcome", "recheck", "--run", runPath, "--tasks", tasksDir, "--date", "2026-12-09"]);
    expect(r.code).toBe(0);
    const after = JSON.parse(readFileSync(runPath, "utf8")) as typeof original & { meta: { notes?: string } };
    expect(after.checks.length).toBeGreaterThan(0);
    expect(after.outputs).toEqual(original.outputs);
    expect(after.verdicts).toEqual(original.verdicts);
    expect(after.meta.notes).toContain("checks recomputed 2026-12-09");
  });
  it("trigger report --split keeps only that split's picks from a full run file", async () => {
    const runFile = join(import.meta.dirname, "fixtures", "trigger-run.json");
    const cases = join(import.meta.dirname, "..", "..", "evals", "trigger", "cases.yml");
    const all = await run(["trigger", "report", "--run", runFile, "--cases", cases, "--format", "json"]);
    const test = await run(["trigger", "report", "--run", runFile, "--cases", cases, "--split", "test", "--format", "json"]);
    expect(all.code).toBe(0);
    expect(test.code).toBe(0);
    expect((JSON.parse(all.out) as { n: number }).n).toBe(100);
    expect((JSON.parse(test.out) as { n: number }).n).toBe(50);
  });
  it("prints usage and exits 2 on missing or unknown subcommands, 0 on --help", async () => {
    expect((await run([])).code).toBe(2);
    expect((await run(["--help"])).code).toBe(0);
    const r = await run(["trigger", "nope", "--skills", "x"]);
    expect(r.code).toBe(2);
    expect((await run(["bogus", "x"])).err).toMatch(/unknown eval type/);
    expect((await run(["trigger", "report", "--no-such-flag"])).code).toBe(2);
  });

  it("trigger prepare, score and report work end to end, and report gates on --min-f1", async () => {
    const root = tmp();
    const skills = writeSkills(root);
    const cases = join(root, "cases.yml");
    writeFileSync(cases, casesYaml());
    const work = join(root, "work");
    const p = await run(["trigger", "prepare", "--skills", skills, "--cases", cases, "--out", work, "--batch", "2"]);
    expect(p.code).toBe(0);
    expect(readdirSync(join(work, "batches"))).toHaveLength(2);

    const picksFile = join(root, "picks.jsonl");
    const wrong = CASES.map((c) => ({ id: opaqueId(c.id, 7), pick: c.id === "b-pos-1" ? null : c.expected }));
    writeFileSync(picksFile, wrong.map((x) => JSON.stringify(x)).join("\n"));
    const out = join(root, "runs", "trigger.json");
    const s = await run(["trigger", "score", "--skills", skills, "--cases", cases, "--picks", picksFile, "--model", "m", "--method", "claude-code-subagent", "--work", work, "--out", out, "--date", "2026-12-09"]);
    expect(s.code).toBe(0);
    expect(s.err).toBe("");
    expect(existsSync(out)).toBe(true);

    const ok = await run(["trigger", "report", "--run", out, "--cases", cases, "--format", "json"]);
    expect(ok.code).toBe(0);
    expect(JSON.parse(ok.out).n).toBe(4);
    const gate = await run(["trigger", "report", "--run", out, "--cases", cases, "--min-f1", "0.8"]);
    expect(gate.code).toBe(1);
    expect(gate.err).toMatch(/beta-skill/);
    expect((await run(["trigger", "report", "--run", out, "--cases", cases, "--min-f1", "2"])).code).toBe(2);
    // The run file covers all 4 cases; --split dev reports on the 2 dev cases only.
    const dev = await run(["trigger", "report", "--run", out, "--cases", cases, "--split", "dev", "--format", "json"]);
    expect(dev.code).toBe(0);
    expect((JSON.parse(dev.out) as { n: number }).n).toBe(2);
  });

  it("rejects invalid picks with exit 2 and writes nothing", async () => {
    const root = tmp();
    const skills = writeSkills(root);
    const cases = join(root, "cases.yml");
    writeFileSync(cases, casesYaml());
    const picks = join(root, "p.jsonl");
    writeFileSync(picks, JSON.stringify({ id: "a-pos-1", pick: "ghost-skill" }));
    const out = join(root, "o.json");
    const r = await run(["trigger", "score", "--skills", skills, "--cases", cases, "--picks", picks, "--model", "m", "--method", "x", "--out", out]);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/not a known skill/);
    expect(existsSync(out)).toBe(false);
  });

  it("scoring warns loudly when descriptions changed since prepare", async () => {
    const root = tmp();
    const skills = writeSkills(root);
    const cases = join(root, "cases.yml");
    writeFileSync(cases, casesYaml());
    const work = join(root, "work");
    await run(["trigger", "prepare", "--skills", skills, "--cases", cases, "--out", work]);
    const skillMd = join(skills, "alpha-skill", "SKILL.md");
    writeFileSync(skillMd, readFileSync(skillMd, "utf8").replace("Drafts alpha", "Writes alpha"));
    const picks = join(root, "p.jsonl");
    writeFileSync(picks, CASES.map((c) => JSON.stringify({ id: opaqueId(c.id, 7), pick: c.expected })).join("\n"));
    const r = await run(["trigger", "score", "--skills", skills, "--cases", cases, "--picks", picks, "--model", "m", "--method", "x", "--work", work, "--out", join(root, "o.json")]);
    expect(r.code).toBe(0);
    expect(r.err).toMatch(/WARNING: the skill descriptions have changed/);
  });

  it("run commands report skipped and exit 0 without ANTHROPIC_API_KEY, writing no file", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const root = tmp();
    const skills = writeSkills(root);
    const cases = join(root, "cases.yml");
    writeFileSync(cases, casesYaml());
    const out = join(root, "o.json");
    const t = await run(["trigger", "run", "--skills", skills, "--cases", cases, "--model", "m", "--out", out]);
    expect(t).toMatchObject({ code: 0 });
    expect(t.out).toContain("SKIPPED: no ANTHROPIC_API_KEY");
    writeTask(root, "alpha-skill", "t-1");
    const o = await run(["outcome", "run", "--tasks", join(root, "tasks"), "--skills", skills, "--model", "m", "--judge-model", "j", "--out", out]);
    expect(o.out).toContain("SKIPPED: no ANTHROPIC_API_KEY");
    expect(existsSync(out)).toBe(false);
  });

  it("outcome prepare, blind, score and report work end to end", async () => {
    const root = tmp();
    const skills = writeSkills(root);
    writeTask(root, "alpha-skill", "t-1");
    const tasks = join(root, "tasks");
    const work = join(root, "work");
    expect((await run(["outcome", "prepare", "--tasks", tasks, "--skills", skills, "--runs", "2", "--out", work])).code).toBe(0);
    expect((await run(["outcome", "blind", "--work", work, "--tasks", tasks])).code).toBe(2); // outputs missing
    for (const r of [1, 2]) {
      writeFileSync(join(work, "gen", "t-1", String(r), "with-skill.out.md"), "OK");
      writeFileSync(join(work, "gen", "t-1", String(r), "without-skill.out.md"), "meh");
    }
    expect((await run(["outcome", "blind", "--work", work, "--tasks", tasks])).code).toBe(0);
    const key = JSON.parse(readFileSync(join(work, "key.json"), "utf8")) as Array<{ run: number; A: string }>;
    const lines = key.flatMap((k) => ["d1", "d2"].map((d) => JSON.stringify({ taskId: "t-1", run: k.run, dimension: d, passA: k.A === "with-skill", passB: k.A !== "with-skill", winner: k.A === "with-skill" ? "A" : "B" })));
    const verdicts = join(root, "v.jsonl");
    writeFileSync(verdicts, lines.join("\n"));
    const out = join(root, "outcome.json");
    const s = await run(["outcome", "score", "--work", work, "--tasks", tasks, "--verdicts", verdicts, "--gen-model", "g", "--judge-model", "j", "--method", "claude-code-subagent", "--out", out]);
    expect(s.code).toBe(0);
    expect(s.out).toContain("Win rate excluding ties: 1.000");
    const rep = await run(["outcome", "report", "--run", out, "--format", "json"]);
    expect(JSON.parse(rep.out).skills[0].pairwise.wins).toBe(4);
  });
});
