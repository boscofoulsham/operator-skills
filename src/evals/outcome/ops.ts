// Outcome eval operations: prepare generation prompts, blind the outputs, score verdicts, run end to end through the API.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { loadSkills } from "../../skill/parse.ts";
import type { Condition, DimensionVerdict, OutcomeTask, ParsedSkill } from "../../types.ts";
import { type ModelClient, mapConcurrent } from "../anthropic.ts";
import { EvalError, parseJsonLines, seededShuffle, sha256 } from "../util.ts";
import { buildGenPrompt, buildJudgePacket, buildSkillContext } from "./prompts.ts";
import { runAllChecks, validateVerdicts } from "./score.ts";
import type { BlindKey, OutcomeOutput, OutcomeRunFile, OutcomeRunMeta } from "./types.ts";

const CONDITIONS: Condition[] = ["with-skill", "without-skill"];

export function skillsByName(root: string): Map<string, ParsedSkill> {
  const m = new Map<string, ParsedSkill>();
  for (const s of loadSkills(root)) m.set(typeof s.frontmatter?.name === "string" ? s.frontmatter.name : s.folderName, s);
  return m;
}

function skillFor(task: OutcomeTask, skills: Map<string, ParsedSkill>): ParsedSkill {
  const s = skills.get(task.skill);
  if (!s) throw new EvalError(`task ${task.id} is for skill "${task.skill}", which was not found under the skills folder`);
  return s;
}

export interface OutcomeManifest {
  seed: number;
  runs: number;
  tasks: Array<{ id: string; skill: string }>;
  /** sha256 of each skill's context block, to detect edits between prepare and score. */
  skillSha256: Record<string, string>;
}

const genDir = (work: string, taskId: string, run: number) => join(work, "gen", taskId, String(run));

export function prepareOutcome(o: { tasks: readonly OutcomeTask[]; skills: Map<string, ParsedSkill>; runs: number; seed: number; outDir: string }): OutcomeManifest {
  if (!Number.isInteger(o.runs) || o.runs < 1) throw new EvalError("--runs must be a whole number of 1 or more");
  const skillSha256: Record<string, string> = {};
  for (const t of o.tasks) {
    const skill = skillFor(t, o.skills);
    skillSha256[t.skill] = sha256(buildSkillContext(skill));
    for (let run = 1; run <= o.runs; run++) {
      const dir = genDir(o.outDir, t.id, run);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "with-skill.md"), buildGenPrompt(t, skill));
      writeFileSync(join(dir, "without-skill.md"), buildGenPrompt(t, null));
    }
  }
  const manifest: OutcomeManifest = { seed: o.seed, runs: o.runs, tasks: o.tasks.map((t) => ({ id: t.id, skill: t.skill })), skillSha256 };
  writeFileSync(join(o.outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  return manifest;
}

export function readOutcomeManifest(work: string): OutcomeManifest {
  try {
    return JSON.parse(readFileSync(join(work, "manifest.json"), "utf8")) as OutcomeManifest;
  } catch {
    throw new EvalError(`no manifest.json in ${work}; run "outcome prepare" first`);
  }
}

/**
 * Assigns which condition is shown as A for every (task, run). Exactly half the pairs (rounded up
 * for with-skill) get with-skill as A, shuffled by seed, so position bias cannot favour one condition.
 */
export function assignBlinding(pairs: ReadonlyArray<{ taskId: string; run: number }>, seed: number): BlindKey[] {
  const ordered = [...pairs].sort((a, b) => a.taskId.localeCompare(b.taskId) || a.run - b.run);
  const flags = seededShuffle(ordered.map((_, i) => i % 2 === 0), seed);
  return ordered.map((p, i) => ({ taskId: p.taskId, run: p.run, A: flags[i] ? "with-skill" : "without-skill" }));
}

/** Reads outputs from gen/<task>/<run>/<condition>.out.md. Throws listing every missing file. */
export function readOutputs(work: string, manifest: OutcomeManifest): OutcomeOutput[] {
  const out: OutcomeOutput[] = [];
  const missing: string[] = [];
  for (const t of manifest.tasks) {
    for (let run = 1; run <= manifest.runs; run++) {
      for (const condition of CONDITIONS) {
        const p = join(genDir(work, t.id, run), `${condition}.out.md`);
        if (!existsSync(p)) missing.push(p);
        else out.push({ taskId: t.id, run, condition, text: readFileSync(p, "utf8") });
      }
    }
  }
  if (missing.length > 0) throw new EvalError(`${missing.length} output file(s) missing, for example:\n${missing.slice(0, 5).map((m) => `  - ${m}`).join("\n")}`);
  return out;
}

export interface BlindResult {
  key: BlindKey[];
  packets: Array<{ taskId: string; run: number; text: string }>;
  warnings: string[];
}

export function blindPackets(tasks: readonly OutcomeTask[], outputs: readonly OutcomeOutput[], manifest: OutcomeManifest, seed: number): BlindResult {
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const pairs = manifest.tasks.flatMap((t) => Array.from({ length: manifest.runs }, (_, i) => ({ taskId: t.id, run: i + 1 })));
  const key = assignBlinding(pairs, seed);
  const warnings: string[] = [];
  const names = [...new Set(manifest.tasks.map((t) => t.skill))];
  const packets = key.map((k) => {
    const task = taskMap.get(k.taskId);
    if (!task) throw new EvalError(`task ${k.taskId} from the manifest was not found in the tasks folder`);
    const get = (c: Condition) => (outputs.find((o) => o.taskId === k.taskId && o.run === k.run && o.condition === c) as OutcomeOutput).text;
    const A = get(k.A);
    const B = get(k.A === "with-skill" ? "without-skill" : "with-skill");
    const text = buildJudgePacket(task, k.run, A, B);
    // A response that names the skill would unblind itself. Report it rather than silently editing the output.
    for (const n of names) if (text.includes(n)) warnings.push(`packet ${k.taskId}/${k.run} mentions "${n}", which may reveal the condition to the judge`);
    return { taskId: k.taskId, run: k.run, text };
  });
  return { key, packets, warnings };
}

export function writeBlind(work: string, r: BlindResult): void {
  for (const p of r.packets) {
    mkdirSync(join(work, "judge", p.taskId), { recursive: true });
    writeFileSync(join(work, "judge", p.taskId, `${p.run}.md`), p.text);
  }
  writeFileSync(join(work, "key.json"), JSON.stringify(r.key, null, 2) + "\n");
}

export function readKey(work: string): BlindKey[] {
  try {
    return z.array(z.object({ taskId: z.string(), run: z.number().int(), A: z.enum(["with-skill", "without-skill"]) })).parse(JSON.parse(readFileSync(join(work, "key.json"), "utf8")));
  } catch {
    throw new EvalError(`no valid key.json in ${work}; run "outcome blind" first`);
  }
}

export interface AssembleInput {
  meta: OutcomeRunMeta;
  tasks: readonly OutcomeTask[];
  outputs: OutcomeOutput[];
  key: BlindKey[];
  verdicts: DimensionVerdict[];
}

export function assembleRunFile(i: AssembleInput): OutcomeRunFile {
  const used = new Set(i.key.map((k) => k.taskId));
  return {
    meta: i.meta,
    tasks: i.tasks.filter((t) => used.has(t.id)).map((t) => ({ id: t.id, skill: t.skill, dimensions: t.dimensions.map((d) => d.id) })),
    outputs: i.outputs,
    key: i.key,
    verdicts: i.verdicts,
    checks: runAllChecks(i.tasks, i.outputs),
  };
}

/** Score from a work folder plus a verdicts file. */
export function scoreOutcome(o: { work: string; tasks: readonly OutcomeTask[]; verdictsText: string; verdictsLabel: string; meta: Omit<OutcomeRunMeta, "runs"> }): OutcomeRunFile {
  const manifest = readOutcomeManifest(o.work);
  const key = readKey(o.work);
  const outputs = readOutputs(o.work, manifest);
  const verdicts = validateVerdicts(o.verdictsText, o.verdictsLabel, o.tasks.filter((t) => manifest.tasks.some((m) => m.id === t.id)), key);
  return assembleRunFile({ meta: { ...o.meta, runs: manifest.runs }, tasks: o.tasks, outputs, key, verdicts });
}

const verdictsLine = z.strictObject({
  taskId: z.string(),
  run: z.number().int(),
  dimension: z.string(),
  winner: z.enum(["A", "B", "tie"]),
  passA: z.boolean(),
  passB: z.boolean(),
  rationale: z.string().optional(),
});

/** End to end through the API: generate both conditions, blind, judge, assemble. Any failed call fails the run. */
export async function runOutcomeApi(o: {
  client: ModelClient;
  genModel: string;
  judgeModel: string;
  tasks: readonly OutcomeTask[];
  skills: Map<string, ParsedSkill>;
  runs: number;
  seed: number;
  concurrency: number;
  meta: Omit<OutcomeRunMeta, "runs">;
}): Promise<OutcomeRunFile> {
  const jobs = o.tasks.flatMap((t) =>
    Array.from({ length: o.runs }, (_, i) => CONDITIONS.map((condition) => ({ task: t, run: i + 1, condition }))).flat(),
  );
  const outputs = await mapConcurrent(jobs, o.concurrency, async (j): Promise<OutcomeOutput> => {
    const prompt = buildGenPrompt(j.task, j.condition === "with-skill" ? skillFor(j.task, o.skills) : null);
    const text = await o.client.complete({ model: o.genModel, user: prompt, maxTokens: 16000 });
    return { taskId: j.task.id, run: j.run, condition: j.condition, text };
  });
  const manifest: OutcomeManifest = { seed: o.seed, runs: o.runs, tasks: o.tasks.map((t) => ({ id: t.id, skill: t.skill })), skillSha256: {} };
  const blind = blindPackets(o.tasks, outputs, manifest, o.seed);
  const judged = await mapConcurrent(blind.packets, o.concurrency, async (p) => {
    const text = await o.client.complete({ model: o.judgeModel, user: p.text, maxTokens: 8000 });
    return parseJsonLines(text, verdictsLine, `judge ${p.taskId}/${p.run}`) as DimensionVerdict[];
  });
  const verdicts = validateVerdicts(judged.flat().map((v) => JSON.stringify(v)).join("\n"), "judge output", o.tasks, blind.key);
  const usage = o.client.usage();
  return assembleRunFile({ meta: { ...o.meta, runs: o.runs, usage }, tasks: o.tasks, outputs, key: blind.key, verdicts });
}

const runSchema = z.object({
  meta: z.object({ date: z.string(), model: z.string(), method: z.string(), seed: z.number(), notes: z.string().optional(), judgeModel: z.string(), runs: z.number().int().positive(), usage: z.object({ calls: z.number(), inputTokens: z.number(), outputTokens: z.number() }).optional() }),
  tasks: z.array(z.object({ id: z.string(), skill: z.string(), dimensions: z.array(z.string()) })),
  outputs: z.array(z.object({ taskId: z.string(), run: z.number(), condition: z.enum(["with-skill", "without-skill"]), text: z.string() })),
  key: z.array(z.object({ taskId: z.string(), run: z.number(), A: z.enum(["with-skill", "without-skill"]) })),
  verdicts: z.array(verdictsLine),
  checks: z.array(z.object({ taskId: z.string(), run: z.number(), condition: z.enum(["with-skill", "without-skill"]), index: z.number(), type: z.string(), value: z.union([z.string(), z.number()]), pass: z.boolean() })),
});

export function readOutcomeRunFile(path: string): OutcomeRunFile {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new EvalError(`cannot read run file ${path}: ${(e as NodeJS.ErrnoException).code ?? "invalid JSON"}`);
  }
  const r = runSchema.safeParse(raw);
  if (!r.success) throw new EvalError(`run file ${path} is not an outcome run file: ${r.error.issues[0]?.path.join(".")} ${r.error.issues[0]?.message}`);
  return r.data as OutcomeRunFile;
}
