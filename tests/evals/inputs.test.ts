// Unit and CLI tests for src/evals/inputs.ts (hashes, the lock file, the append-only merge) and the
// freshness checks and commands built on it: outcome recheck, lock, and the --only-task / --exclude-task filters.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { evalsCommand } from "../../src/evals/cli.ts";
import { outcomeFreshness, outcomeInputsProblems, triggerInputsProblems } from "../../src/evals/freshness.ts";
import { type LockFile, LOCK_NAME, casesForPicks, casesSha256, describeEntryChange, lockConsistencyProblems, mergeLock, readLock, taskBodyHashes, taskBodySha256, taskHashes, taskSha256, writeLock } from "../../src/evals/inputs.ts";
import { runOutcomeApi, skillsByName } from "../../src/evals/outcome/ops.ts";
import { computeOutcomeReport, formatOutcomeReport, restrictToTasks } from "../../src/evals/outcome/score.ts";
import { loadTasks } from "../../src/evals/outcome/tasks.ts";
import type { OutcomeRunFile } from "../../src/evals/outcome/types.ts";
import type { TriggerRunRecord } from "../../src/evals/trigger/ops.ts";
import { CASES, tmp, writeSkills, writeTask } from "./helpers.ts";

const H = (c: string) => c.repeat(64);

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

/** A repo-like temp folder: two skills, three tasks (two for alpha, one for beta), and an outcome run file made from them. */
async function fixture() {
  const root = tmp();
  const skillsDir = writeSkills(root);
  writeTask(root, "alpha-skill", "t-1");
  writeTask(root, "alpha-skill", "t-2");
  writeTask(root, "beta-skill", "t-3");
  const tasksDir = join(root, "tasks");
  const tasks = loadTasks(tasksDir);
  // Each generated answer differs, as real runs do: the freshness gate fails two identical outputs for one task and condition.
  let generated = 0;
  const client = {
    usage: () => ({ calls: 1, inputTokens: 1, outputTokens: 1 }),
    complete: async (r: { model: string; user: string }) => {
      if (r.model !== "judge") return `OK ${++generated}`;
      const ids = [...r.user.matchAll(/"dimension": "(\w+)"/g)].map((m) => m[1]);
      const [, task, runNo] = /task (\S+), run (\d+)/.exec(r.user) as RegExpExecArray;
      return ids.map((d) => JSON.stringify({ taskId: task, run: Number(runNo), dimension: d, passA: true, passB: false, winner: "A" })).join("\n");
    },
  };
  const file = await runOutcomeApi({ client, genModel: "gen", judgeModel: "judge", tasks, skills: skillsByName(skillsDir), runs: 2, seed: 7, concurrency: 2, meta: { date: "2026-12-09", model: "gen", judgeModel: "judge", method: "anthropic-api", seed: 7 } });
  const runsDir = join(root, "runs");
  mkdirSync(runsDir);
  const runPath = join(runsDir, "outcome-2026-12-09.json");
  writeFileSync(runPath, JSON.stringify(file));
  return { root, skillsDir, tasksDir, tasks, file, runsDir, runPath };
}

const edit = (path: string, from: string | RegExp, to: string) => {
  const s = readFileSync(path, "utf8");
  const t = s.replace(from, to);
  expect(t).not.toBe(s);
  writeFileSync(path, t);
};

describe("taskBodySha256", () => {
  it("ignores the checks, comments, spacing and key order, and is recorded by new runs", async () => {
    const { tasksDir, tasks, file, runPath } = await fixture();
    const t = tasks[0]!;
    const body = taskBodySha256(t);
    const whole = taskSha256(t);
    const yml = join(t.dir, "task.yml");
    edit(yml, "value: 5", "value: 500");
    edit(yml, "  - type: contains", "  # a comment\n  - type: contains");
    const t2 = loadTasks(tasksDir).find((x) => x.id === t.id)!;
    expect(taskBodySha256(t2)).toBe(body);
    expect(taskSha256(t2)).not.toBe(whole);
    // key order does not matter either
    writeFileSync(yml, `dimensions:\n  - id: d1\n    question: "Is it good?"\n  - id: d2\n    question: "Is it short?"\ninputs: [data.csv]\nprompt: |\n  Do the thing with data.csv.\ntitle: Test task\nskill: alpha-skill\nid: t-1\n`);
    expect(taskBodySha256(loadTasks(tasksDir).find((x) => x.id === t.id)!)).toBe(body);
    // a fresh run records it for every task
    expect(file.taskBodySha256).toEqual(taskBodyHashes(tasks));
    expect(JSON.parse(readFileSync(runPath, "utf8")).taskBodySha256["t-1"]).toBe(body);
  });
  it("changes with the prompt, a rubric question, a dimension, the input list or an input file", async () => {
    const { tasksDir, tasks } = await fixture();
    const base = taskBodyHashes(tasks);
    const mutate = (id: string, f: (dir: string) => void) => {
      const t = tasks.find((x) => x.id === id)!;
      const keep = readFileSync(join(t.dir, "task.yml"), "utf8");
      const data = readFileSync(join(t.dir, "data.csv"), "utf8");
      f(t.dir);
      const now = taskBodySha256(loadTasks(tasksDir).find((x) => x.id === id)!);
      writeFileSync(join(t.dir, "task.yml"), keep);
      writeFileSync(join(t.dir, "data.csv"), data);
      return now;
    };
    expect(mutate("t-1", (d) => edit(join(d, "task.yml"), "Do the thing", "Do another thing"))).not.toBe(base["t-1"]);
    expect(mutate("t-1", (d) => edit(join(d, "task.yml"), "Is it good?", "Is it fine?"))).not.toBe(base["t-1"]);
    expect(mutate("t-1", (d) => edit(join(d, "task.yml"), "id: d2", "id: d9"))).not.toBe(base["t-1"]);
    expect(mutate("t-1", (d) => writeFileSync(join(d, "data.csv"), "a,b\n1,3\n"))).not.toBe(base["t-1"]);
    expect(mutate("t-1", (d) => edit(join(d, "task.yml"), "title: Test task", "title: Other"))).not.toBe(base["t-1"]);
    expect(mutate("t-1", (d) => edit(join(d, "task.yml"), "value: 5", "value: 6"))).toBe(base["t-1"]);
  });
});

describe("the lock file", () => {
  it("readLock returns null when missing and fails loudly when invalid, never 'no lock'", () => {
    const dir = tmp();
    expect(readLock(join(dir, "none.json"))).toBeNull();
    writeFileSync(join(dir, "bad.json"), "{not json");
    expect(() => readLock(join(dir, "bad.json"))).toThrow(/invalid JSON/);
    writeFileSync(join(dir, "wrong.json"), JSON.stringify({ version: 2, files: {} }));
    expect(() => readLock(join(dir, "wrong.json"))).toThrow(/is invalid/);
    writeFileSync(join(dir, "extra.json"), JSON.stringify({ version: 1, files: { "a.json": { casesSha256: H("a"), surprise: 1 } } }));
    expect(() => readLock(join(dir, "extra.json"))).toThrow(/is invalid/);
    writeFileSync(join(dir, "short.json"), JSON.stringify({ version: 1, files: { "a.json": { casesSha256: "abc" } } }));
    expect(() => readLock(join(dir, "short.json"))).toThrow(/is invalid/);
  });
  it("writeLock sorts entries, creates folders and round-trips", () => {
    const p = join(tmp(), "deep", "dir", LOCK_NAME);
    const lock: LockFile = { version: 1, files: { "b.json": { casesSha256: H("b") }, "a.json": { taskSha256: { x: H("1") }, taskBodySha256: { x: H("2") } } } };
    writeLock(p, lock);
    expect(Object.keys(JSON.parse(readFileSync(p, "utf8")).files)).toEqual(["a.json", "b.json"]);
    expect(readLock(p)).toEqual(lock);
  });
  it("mergeLock is append-only: it adds new entries, refuses to change one, and --force replaces and lists every difference", () => {
    const existing: LockFile["files"] = { "a.json": { casesSha256: H("a") }, "gone.json": { casesSha256: H("g") } };
    const same = mergeLock(existing, { "a.json": { casesSha256: H("a") } }, false);
    expect(same.refused).toEqual([]);
    expect(same.changes).toEqual({ added: [], changed: [], removed: [] });
    expect(Object.keys(same.merged)).toEqual(["a.json", "gone.json"]); // nothing dropped without --force
    const add = mergeLock(existing, { "a.json": { casesSha256: H("a") }, "n.json": { casesSha256: H("n") } }, false);
    expect(add.changes.added).toEqual(["n.json"]);
    expect(add.merged["n.json"]).toEqual({ casesSha256: H("n") });
    const relabel = mergeLock(existing, { "a.json": { casesSha256: H("z") } }, false);
    expect(relabel.refused).toHaveLength(1);
    expect(relabel.refused[0]).toMatch(/a\.json: .*reviewed record/);
    expect(relabel.merged["a.json"]).toEqual({ casesSha256: H("a") });
    const forced = mergeLock(existing, { "a.json": { casesSha256: H("z") }, "n.json": { casesSha256: H("n") } }, true);
    expect(forced.refused).toEqual([]);
    expect(forced.changes).toEqual({ added: ["n.json"], changed: ["a.json"], removed: ["gone.json"] });
    expect(Object.keys(forced.merged).sort()).toEqual(["a.json", "n.json"]);
    // key order inside an entry is not a change
    const a: LockFile["files"] = { "t.json": { taskSha256: { x: H("1"), y: H("2") } } };
    expect(mergeLock(a, { "t.json": { taskSha256: { y: H("2"), x: H("1") } } }, false).refused).toEqual([]);
  });
  it("lockConsistencyProblems flags entries that disagree with a run file's own hashes or name a missing file", () => {
    const lock: LockFile = { version: 1, files: { "o.json": { taskSha256: { a: H("1"), b: H("2") }, taskBodySha256: { a: H("3") } }, "t.json": { casesSha256: H("4") }, "x.json": { casesSha256: H("5") }, "free.json": { taskSha256: { a: H("9") } } } };
    const own: Record<string, ReturnType<Parameters<typeof lockConsistencyProblems>[1]>> = {
      "o.json": { taskSha256: { a: H("1"), b: H("2") }, taskBodySha256: { a: H("3") } },
      "t.json": { casesSha256: H("4") },
      "free.json": {}, // records nothing itself: nothing to disagree with
    };
    expect(lockConsistencyProblems(lock, (n) => own[n] ?? null)).toEqual([expect.stringMatching(/x\.json: .*does not exist/)]);
    own["o.json"] = { taskSha256: { a: H("1"), b: H("f") }, taskBodySha256: { a: H("e") } };
    own["t.json"] = { casesSha256: H("d") };
    const p = lockConsistencyProblems(lock, (n) => own[n] ?? null);
    expect(p).toHaveLength(4);
    expect(p.join("\n")).toMatch(/taskSha256 for b/);
    expect(p.join("\n")).toMatch(/taskBodySha256 for a/);
    expect(p.join("\n")).toMatch(/casesSha256 .*disagrees/);
  });
  it("describeEntryChange lists only the hashes that differ", () => {
    expect(describeEntryChange({ taskSha256: { a: H("1"), b: H("2") } }, { taskSha256: { a: H("1"), b: H("3") }, taskBodySha256: { a: H("4") } })).toEqual([
      `taskSha256 b ${H("2").slice(0, 12)} -> ${H("3").slice(0, 12)}`,
      `taskBodySha256 a (none) -> ${H("4").slice(0, 12)}`,
    ]);
    expect(describeEntryChange({ casesSha256: H("1") }, undefined)).toEqual([`casesSha256 ${H("1").slice(0, 12)} -> (none)`]);
    expect(describeEntryChange({ casesSha256: H("1") }, { casesSha256: H("1") })).toEqual([]);
  });
});

describe("cases hashes", () => {
  it("casesSha256 does not depend on order and does depend on every field", () => {
    const h = casesSha256(CASES);
    expect(casesSha256([...CASES].reverse())).toBe(h);
    for (const change of [{ expected: null }, { prompt: "changed" }, { split: "test" as const }, { id: "other" }]) {
      expect(casesSha256(CASES.map((c, i) => (i === 0 ? { ...c, ...change } : c)))).not.toBe(h);
    }
  });
  it("casesForPicks keeps the covered cases and throws when a pick names a case that is gone", () => {
    expect(casesForPicks(CASES, ["a-pos-1", "b-pos-1"]).map((c) => c.id)).toEqual(["a-pos-1", "b-pos-1"]);
    expect(() => casesForPicks(CASES, ["a-pos-1", "ghost"])).toThrow(/no longer exist: ghost/);
  });
});

describe("freshness of inputs", () => {
  const trig = (extra: Partial<TriggerRunRecord>): TriggerRunRecord => ({ meta: { date: "d", model: "m", method: "x", seed: 7 }, catalogueSha256: H("c"), picks: [{ id: "a-pos-1", pick: "alpha-skill" }], ...extra }) as TriggerRunRecord;
  const ctx = (lock: LockFile | null) => ({ items: CASES, runName: "trigger-x.json", lock });
  it("trigger: own hash wins, then the lock, and with neither the file is unverified", () => {
    const now = casesSha256(CASES.filter((c) => c.id === "a-pos-1"));
    expect(triggerInputsProblems(trig({ casesSha256: now }), ctx(null))).toEqual([]);
    expect(triggerInputsProblems(trig({}), ctx({ version: 1, files: { "trigger-x.json": { casesSha256: now } } }))).toEqual([]);
    expect(triggerInputsProblems(trig({}), ctx(null))[0]).toMatch(/inputs unverified/);
    expect(triggerInputsProblems(trig({}), ctx({ version: 1, files: {} }))[0]).toMatch(/inputs unverified/);
    expect(triggerInputsProblems(trig({ casesSha256: H("0") }), ctx({ version: 1, files: { "trigger-x.json": { casesSha256: now } } }))[0]).toMatch(/recorded in the run file/);
    expect(triggerInputsProblems(trig({}), ctx({ version: 1, files: { "trigger-x.json": { casesSha256: H("0") } } }))[0]).toMatch(/from the lock file/);
  });

  it("outcome: unverified, task gone, stale body (re-run), stale checks only (recheck), and fresh", async () => {
    const { tasks, file } = await fixture();
    const ictx = (items = tasks, lock: LockFile | null = null) => ({ items, runName: "outcome-x.json", lock });
    expect(outcomeInputsProblems(file, ictx())).toEqual([]);
    // no recorded hash anywhere
    const bare: OutcomeRunFile = { ...file };
    delete bare.taskSha256;
    delete bare.taskBodySha256;
    expect(outcomeInputsProblems(bare, ictx()).every((m) => /inputs unverified/.test(m))).toBe(true);
    // lock supplies both
    const lock: LockFile = { version: 1, files: { "outcome-x.json": { taskSha256: taskHashes(tasks), taskBodySha256: taskBodyHashes(tasks) } } };
    expect(outcomeInputsProblems(bare, ictx(tasks, lock))).toEqual([]);
    // a task that no longer exists
    expect(outcomeInputsProblems(file, ictx(tasks.filter((t) => t.id !== "t-2")))[0]).toMatch(/t-2: task no longer exists/);
    // checks-only change: stale, and says recheck can re-score
    const t1 = tasks.find((t) => t.id === "t-1")!;
    edit(join(t1.dir, "task.yml"), "value: 5", "value: 50");
    const after = loadTasks(join(t1.dir, "..", ".."));
    const checksOnly = outcomeInputsProblems(file, ictx(after));
    expect(checksOnly).toHaveLength(1);
    expect(checksOnly[0]).toMatch(/t-1: stale outcome run.*prompt, rubric and inputs are unchanged \(only the checks or the file's formatting changed\).*outcome recheck/);
    // same change against a file with no body hash anywhere: stale, with the generic hint
    const noBody: OutcomeRunFile = { ...file };
    delete noBody.taskBodySha256;
    expect(outcomeInputsProblems(noBody, ictx(after))[0]).toMatch(/re-run, or "outcome recheck" for a checks-only change/);
    // an input edit changes the body: re-run needed, and it is not described as a checks-only change
    writeFileSync(join(t1.dir, "data.csv"), "a,b\n9,9\n");
    const body = outcomeInputsProblems(file, ictx(loadTasks(join(t1.dir, "..", ".."))));
    expect(body[0]).toMatch(/t-1: stale outcome run: the task body .* re-run needed/);
    expect(body[0]).not.toMatch(/only the checks/);
  });

  it("outcomeFreshness adds the skill-folder checks to the inputs checks", async () => {
    const { tasks, file, skillsDir, root } = await fixture();
    const ictx = { items: tasks, runName: "outcome-x.json", lock: null };
    expect(outcomeFreshness(file, skillsDir, ictx)).toEqual([]);
    const noSkillHash: OutcomeRunFile = { ...file };
    delete noSkillHash.skillSha256;
    expect(outcomeFreshness(noSkillHash, skillsDir, ictx)[0]).toMatch(/records no skill sha256/);
    writeFileSync(join(root, "skills", "alpha-skill", "SKILL.md"), "---\nname: alpha-skill\ndescription: changed\n---\n");
    expect(outcomeFreshness(file, skillsDir, ictx)[0]).toMatch(/alpha-skill: stale outcome run/);
    expect(outcomeFreshness({ ...file, skillSha256: { ...file.skillSha256, "alpha-skill": H("0"), "beta-skill": H("0") } }, join(root, "nowhere"), ictx).join("\n")).toBeDefined();
  });
});

describe("outcome recheck refuses unless only the checks changed", () => {
  const recheck = (f: Awaited<ReturnType<typeof fixture>>, more: string[] = []) => run(["outcome", "recheck", "--run", f.runPath, "--tasks", f.tasksDir, "--date", "2026-12-10", ...more]);
  const before = (f: Awaited<ReturnType<typeof fixture>>) => readFileSync(f.runPath, "utf8");

  it("re-scores and re-blesses a checks-only change, updating the file and the lock", async () => {
    const f = await fixture();
    const yml = join(f.tasksDir, "alpha-skill", "t-1", "task.yml");
    edit(yml, "value: 5", "value: 5000");
    edit(yml, '    value: "OK"', '    value: "OK"\n  - type: icontains\n    value: "ok"');
    const lockPath = join(f.runsDir, LOCK_NAME);
    writeLock(lockPath, { version: 1, files: { "outcome-2026-12-09.json": { taskSha256: { "t-1": H("1") }, taskBodySha256: { "t-1": taskBodyHashes(loadTasks(f.tasksDir))["t-1"]! } } } });
    const r = await recheck(f);
    expect(r.code, r.err).toBe(0);
    const after = JSON.parse(readFileSync(f.runPath, "utf8")) as OutcomeRunFile;
    expect(after.checks.filter((c) => c.taskId === "t-1").length).toBe(2 * 2 * 3); // 2 conditions x 2 runs x 3 checks
    expect(after.outputs).toEqual(f.file.outputs);
    expect(after.verdicts).toEqual(f.file.verdicts);
    expect(after.taskSha256).toEqual(taskHashes(loadTasks(f.tasksDir)));
    expect(after.taskBodySha256).toEqual(f.file.taskBodySha256);
    expect(readLock(lockPath)?.files["outcome-2026-12-09.json"]?.taskSha256).toEqual(after.taskSha256);
    expect(after.meta.notes).toContain("checks recomputed 2026-12-10");
  });

  it.each([
    ["an input file", (d: string) => writeFileSync(join(d, "data.csv"), "a,b\n100,200\n"), /task body .*differs/],
    ["a rubric question", (d: string) => edit(join(d, "task.yml"), "Is it good?", "Is it good enough to pass?"), /task body .*differs/],
    ["the prompt", (d: string) => edit(join(d, "task.yml"), "Do the thing", "Do the other thing"), /task body .*differs/],
    ["a dimension id", (d: string) => edit(join(d, "task.yml"), "id: d1", "id: d1x"), /task body .*differs|rubric dimensions/],
  ])("refuses (exit 1) after %s changed, and writes nothing", async (_name, mutate, msg) => {
    const f = await fixture();
    const t1 = join(f.tasksDir, "alpha-skill", "t-1");
    mutate(t1);
    // a checks change at the same time does not make it pass
    edit(join(t1, "task.yml"), "value: 5", "value: 5000");
    const was = before(f);
    const r = await recheck(f);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/refusing to recheck/);
    expect(r.err).toMatch(/t-1:/);
    expect(r.err).toMatch(msg);
    expect(r.err).not.toMatch(/t-2:/);
    expect(before(f)).toBe(was);
  });

  it("refuses when neither the run file nor the lock records a body hash, and uses the lock when the file has none", async () => {
    const f = await fixture();
    const bare = JSON.parse(before(f)) as Record<string, unknown>;
    delete bare.taskBodySha256;
    writeFileSync(f.runPath, JSON.stringify(bare));
    const was = before(f);
    const r = await recheck(f);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/cannot prove that only the checks changed/);
    expect(before(f)).toBe(was);
    // with a lock entry that records the bodies, it proceeds
    writeLock(join(f.runsDir, LOCK_NAME), { version: 1, files: { "outcome-2026-12-09.json": { taskBodySha256: taskBodyHashes(f.tasks) } } });
    const ok = await recheck(f);
    expect(ok.code, ok.err).toBe(0);
    expect((JSON.parse(before(f)) as OutcomeRunFile).taskBodySha256).toEqual(taskBodyHashes(f.tasks));
  });

  it("refuses when a measured task is gone", async () => {
    const f = await fixture();
    cpSync(f.tasksDir, join(f.root, "tasks2"), { recursive: true });
    const r = await run(["outcome", "recheck", "--run", f.runPath, "--tasks", join(f.root, "tasks2", "alpha-skill")]);
    expect(r.code).toBe(2);
  });
});

describe("evals lock is append-only", () => {
  const lockArgs = (f: Awaited<ReturnType<typeof fixture>>, more: string[] = []) => ["lock", "--runs-dir", f.runsDir, "--cases", join(f.root, "cases.yml"), "--tasks", f.tasksDir, ...more];

  async function withBare() {
    const f = await fixture();
    writeFileSync(join(f.root, "cases.yml"), "version: 1\ncases:\n  - id: a-pos-1\n    for: alpha-skill\n    kind: positive\n    split: dev\n    prompt: hi\n    expected: alpha-skill\n");
    // an older run file: no hashes of its own
    const bare = JSON.parse(readFileSync(f.runPath, "utf8")) as Record<string, unknown>;
    delete bare.taskSha256;
    delete bare.taskBodySha256;
    writeFileSync(f.runPath, JSON.stringify(bare));
    return f;
  }

  it("adds a new entry, records body hashes, and refuses to change it later without --force", async () => {
    const f = await withBare();
    const first = await run(lockArgs(f));
    expect(first.code, first.err).toBe(0);
    expect(first.out).toMatch(/1 added, 0 changed, 0 removed/);
    expect(first.out).toMatch(/reviewed record/);
    const lockPath = join(f.runsDir, LOCK_NAME);
    const entry = readLock(lockPath)?.files["outcome-2026-12-09.json"];
    expect(entry?.taskBodySha256).toEqual(taskBodyHashes(f.tasks));
    expect(entry?.taskSha256).toEqual(taskHashes(f.tasks));
    // running it again changes nothing
    const again = await run(lockArgs(f));
    expect(again.code).toBe(0);
    expect(again.out).toMatch(/0 added, 0 changed, 0 removed/);
    // relabelling: a changed input would re-bless a changed task, so lock refuses
    const was = readFileSync(lockPath, "utf8");
    writeFileSync(join(f.tasksDir, "alpha-skill", "t-1", "data.csv"), "a,b\n7,7\n");
    const refused = await run(lockArgs(f));
    expect(refused.code).toBe(1);
    expect(refused.err).toMatch(/refusing to change.*outcome-2026-12-09\.json: .*reviewed record/s);
    expect(readFileSync(lockPath, "utf8")).toBe(was);
    // with --force it rewrites, and prints every changed entry
    const forced = await run(lockArgs(f, ["--force"]));
    expect(forced.code).toBe(0);
    expect(forced.out).toMatch(/0 added, 1 changed, 0 removed/);
    expect(forced.out).toMatch(/changed outcome-2026-12-09\.json/);
    expect(forced.out).toMatch(/taskSha256 t-1 [0-9a-f]{12} -> [0-9a-f]{12}/);
    expect(forced.out).toMatch(/taskBodySha256 t-1 [0-9a-f]{12} -> [0-9a-f]{12}/);
    expect(readFileSync(lockPath, "utf8")).not.toBe(was);
  });

  it("does not add an entry for a run file that records its own hashes, and --force lists removed entries", async () => {
    const f = await fixture(); // records its own hashes
    writeFileSync(join(f.root, "cases.yml"), "version: 1\ncases:\n  - id: a-pos-1\n    for: alpha-skill\n    kind: positive\n    split: dev\n    prompt: hi\n    expected: alpha-skill\n");
    const lockPath = join(f.runsDir, LOCK_NAME);
    const r = await run(lockArgs(f));
    expect(r.code, r.err).toBe(0);
    expect(r.out).toMatch(/0 entries, 0 added/);
    expect(readLock(lockPath)?.files).toEqual({});
    // an entry left behind for a file that now records its own hashes is kept without --force and removed, loudly, with it
    writeLock(lockPath, { version: 1, files: { "outcome-2026-12-09.json": { taskSha256: f.file.taskSha256 as Record<string, string> } } });
    expect((await run(lockArgs(f))).out).toMatch(/1 entry, 0 added, 0 changed, 0 removed/);
    const forced = await run(lockArgs(f, ["--force"]));
    expect(forced.out).toMatch(/0 added, 0 changed, 1 removed/);
    expect(forced.out).toMatch(/removed outcome-2026-12-09\.json/);
    expect(existsSync(lockPath)).toBe(true);
  });

  it("fails with exit 2 when an existing lock file is invalid, never treating it as empty", async () => {
    const f = await withBare();
    writeFileSync(join(f.runsDir, LOCK_NAME), "[]");
    const r = await run(lockArgs(f));
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/is invalid/);
  });
});

describe("outcome report --only-task and --exclude-task", () => {
  it("restrictToTasks keeps the named tasks with their outputs, verdicts, checks, key, hashes and leaks", async () => {
    const { file } = await fixture();
    const only = restrictToTasks(file, { only: ["t-1", "t-3"] });
    expect(only.tasks.map((t) => t.id)).toEqual(["t-1", "t-3"]);
    expect(new Set(only.outputs.map((o) => o.taskId))).toEqual(new Set(["t-1", "t-3"]));
    expect(new Set(only.verdicts.map((o) => o.taskId))).toEqual(new Set(["t-1", "t-3"]));
    expect(new Set(only.key.map((o) => o.taskId))).toEqual(new Set(["t-1", "t-3"]));
    expect(Object.keys(only.taskSha256 ?? {})).toEqual(["t-1", "t-3"]);
    expect(Object.keys(only.taskBodySha256 ?? {})).toEqual(["t-1", "t-3"]);
    expect(only.leaks?.every((l) => l.taskId !== "t-2")).toBe(true);
    const ex = restrictToTasks(file, { exclude: ["t-1"] });
    expect(ex.tasks.map((t) => t.id)).toEqual(["t-2", "t-3"]);
    expect(Object.keys(ex.skillSha256 ?? {}).sort()).toEqual(["alpha-skill", "beta-skill"]);
    expect(restrictToTasks(file, { exclude: ["t-1", "t-2"] }).skillSha256).toEqual({ "beta-skill": (file.skillSha256 as Record<string, string>)["beta-skill"] });
    expect(restrictToTasks(file, { only: ["t-1", "t-2"], exclude: ["t-2"] }).tasks.map((t) => t.id)).toEqual(["t-1"]);
    expect(restrictToTasks(file, {})).toBe(file);
    expect(restrictToTasks(file, { only: [], exclude: [] })).toBe(file);
    expect(() => restrictToTasks(file, { only: ["nope"] })).toThrow(/not in this run file: nope/);
    expect(() => restrictToTasks(file, { exclude: ["nope"] })).toThrow(/not in this run file/);
    expect(() => restrictToTasks(file, { exclude: ["t-1", "t-2", "t-3"] })).toThrow(/leave no tasks/);
    // a file without optional fields stays without them
    const old: OutcomeRunFile = { ...file };
    delete old.taskSha256;
    delete old.taskBodySha256;
    delete old.skillSha256;
    delete old.leaks;
    const r = restrictToTasks(old, { only: ["t-1"] });
    expect(r.taskSha256).toBeUndefined();
    expect(r.leaks).toBeUndefined();
  });

  it("the report counts only the kept tasks, says it is a subset, and warns below 3 tasks per skill", async () => {
    const f = await fixture();
    const all = await run(["outcome", "report", "--run", f.runPath, "--format", "json"]);
    const sub = await run(["outcome", "report", "--run", f.runPath, "--skill", "alpha-skill", "--exclude-task", "t-1", "--format", "json"]);
    expect(sub.code).toBe(0);
    const skills = JSON.parse(sub.out).skills as Array<{ skill: string; tasks: number; pairwise: { n: number } }>;
    expect(skills.map((s) => [s.skill, s.tasks])).toEqual([["alpha-skill", 1]]);
    expect(skills[0]?.pairwise.n).toBe((JSON.parse(all.out).skills as Array<{ skill: string; pairwise: { n: number } }>).find((s) => s.skill === "alpha-skill")!.pairwise.n / 2);
    const md = await run(["outcome", "report", "--run", f.runPath, "--only-task", "t-3", "--exclude-task", "t-2"]);
    expect(md.out).toMatch(/Only 1 task here: the task-clustered bootstrap interval below is near-meaningless/);
    expect(md.out).toMatch(/Task filter: only t-3; excluding t-2\. This is a subset of the run file/);
    expect(md.out).not.toMatch(/alpha-skill/);
    const bad = await run(["outcome", "report", "--run", f.runPath, "--only-task", "zzz"]);
    expect(bad.code).toBe(2);
    expect(bad.err).toMatch(/not in this run file: zzz/);
  });

  it("freshness is judged on the whole run, so a filter cannot hide a stale task", async () => {
    const f = await fixture();
    // make t-2 stale (body changed) and report only on t-1
    writeFileSync(join(f.tasksDir, "alpha-skill", "t-2", "data.csv"), "a,b\n5,5\n");
    const ok = await run(["outcome", "report", "--run", f.runPath, "--only-task", "t-1", "--tasks", f.tasksDir, "--skills", f.skillsDir, "--format", "json"]);
    expect(ok.code).toBe(1);
    expect(ok.err).toMatch(/t-2: stale outcome run/);
    expect(ok.err).not.toMatch(/t-1:/);
  });

  it("formatOutcomeReport notes few tasks below FEW_TASKS (5), so 3-task held-out reports carry the warning, and not at 5", async () => {
    const { file } = await fixture();
    const text = formatOutcomeReport(computeOutcomeReport(file), file.meta);
    expect(text).toMatch(/## alpha-skill \(2 tasks/);
    expect(text).toMatch(/Only 2 tasks here/);
    const three = computeOutcomeReport({ ...file });
    for (const sk of three.skills) sk.tasks = 3;
    expect(formatOutcomeReport(three, file.meta)).toMatch(/Only 3 tasks here: .*fewer than 5 tasks/);
    const five = computeOutcomeReport({ ...file });
    for (const sk of five.skills) sk.tasks = 5;
    expect(formatOutcomeReport(five, file.meta)).not.toMatch(/near-meaningless/);
  });
});
