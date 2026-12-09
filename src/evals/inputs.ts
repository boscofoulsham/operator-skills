// Hashes of the inputs a run file was made with, and the lock file that vouches for older run files.
// A run file records these hashes itself from now on. Files committed before that have none, so
// evals/runs/inputs.lock.json (written by `skillcheck evals lock`) holds them instead. The gate compares the
// current inputs with the recorded ones: editing an `expected` label or a task check without a re-run fails.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import type { OutcomeTask, TriggerCase } from "../types.ts";
import { EvalError, sha256 } from "./util.ts";

export const LOCK_NAME = "inputs.lock.json";

/** sha256 of the canonical parsed cases: id, expected, split and prompt of each case, sorted by id. */
export function casesSha256(cases: readonly TriggerCase[]): string {
  const rows = [...cases].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((c) => [c.id, c.expected, c.split, c.prompt]);
  return sha256(JSON.stringify(rows));
}

/** The cases a trigger run covered: the loaded cases whose ids have a pick. Throws if a pick names a case that no longer exists. */
export function casesForPicks(cases: readonly TriggerCase[], pickIds: readonly string[]): TriggerCase[] {
  const ids = new Set(pickIds);
  const known = new Set(cases.map((c) => c.id));
  const gone = [...ids].filter((id) => !known.has(id));
  if (gone.length > 0) throw new EvalError(`the run has picks for cases that no longer exist: ${gone.slice(0, 5).join(", ")}`);
  return cases.filter((c) => ids.has(c.id));
}

/** sha256 over task.yml (raw bytes) and each input file it lists, in sorted name order, with names and lengths framed. */
export function taskSha256(task: OutcomeTask): string {
  const h = createHash("sha256");
  for (const name of ["task.yml", ...[...task.inputs].sort()]) {
    const bytes = readFileSync(join(task.dir, name));
    h.update(`${name}\0${bytes.length}\0`);
    h.update(bytes);
    h.update("\0");
  }
  return h.digest("hex");
}

export function taskHashes(tasks: readonly OutcomeTask[]): Record<string, string> {
  return Object.fromEntries([...tasks].sort((a, b) => (a.id < b.id ? -1 : 1)).map((t) => [t.id, taskSha256(t)]));
}

const hex = z.string().regex(/^[0-9a-f]{64}$/);
const lockSchema = z.object({
  version: z.literal(1),
  files: z.record(z.string(), z.strictObject({ casesSha256: hex.optional(), taskSha256: z.record(z.string(), hex).optional() })),
});
export type LockFile = z.infer<typeof lockSchema>;
export type LockEntry = LockFile["files"][string];

/** Reads the lock file, or null if it does not exist. A lock file that exists but is invalid is an error, never "no lock". */
export function readLock(path: string): LockFile | null {
  if (!existsSync(path)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new EvalError(`cannot read lock file ${path}: invalid JSON`);
  }
  const r = lockSchema.safeParse(raw);
  if (!r.success) throw new EvalError(`lock file ${path} is invalid: ${r.error.issues[0]?.path.join(".")} ${r.error.issues[0]?.message}`);
  return r.data;
}

export function writeLock(path: string, lock: LockFile): void {
  const files = Object.fromEntries(Object.entries(lock.files).sort(([a], [b]) => (a < b ? -1 : 1)));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ version: 1, files }, null, 2) + "\n");
}
