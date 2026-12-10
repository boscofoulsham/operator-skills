// Compares each committed or archived run file with the file the eval-live bot committed, and prints what is identical
// and which fields differ. Needs the bot branches: git fetch origin 'refs/heads/eval-run/*:refs/remotes/origin/eval-run/*'
// Usage: node evals/runs/verify-provenance.ts
// The table of files is the same one as in PROVENANCE.md. The bot commits are recorded by full SHA there, so the check
// still works from those SHAs if the branch names are deleted but the commits are still in the clone.
// Only the files the eval-live bot produced are listed. The gated runs were made by subagents, not by the bot, so there is no
// bot file to compare them with: the outcome runs (evals/runs/outcome-2026-12-10T1630Z-*.json on the development set and
// evals/runs/heldout/heldout5-2026-12-10T1630Z-*.json on blind set 5) and the trigger runs (evals/runs/trigger-2026-12-10-*.json).
// The same holds for every earlier 10 December run in the archive folders (the 1040Z and 1510Z files).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

interface Entry {
  file: string;
  bot: string;
  botPath: string;
  /** Compare only these task ids (a one-skill file cut from a two-skill run). */
  onlyTasks?: string[];
  /** With onlyTasks: the skill whose folder hash is kept in skillSha256. */
  onlySkill?: string;
}

const BOT = {
  a: "955100b5dbe6be78c86c97300ca8ae2e60447175",
  b: "354308a0cec6ddab04782e09398f1ba20d30c89a",
  d: "ba69583d45329ca4b1062783e255a542c5b44f18",
  e: "f6a035a545dd09d88885b1378564020a596483b8",
  g: "0b47bbc54ffdca3a2e76cc66af038c8f7831c9d4",
  h: "799442c853ddffa9e89de05b813c5cfd95157c34",
};
const WMR = ["wmr-01", "wmr-02", "wmr-03", "wmr-04"];

const ENTRIES: Entry[] = [
  // Moved to archive/ (same file name) when the pooled development runs of 2026-12-10 (1040Z, themselves archived since) replaced it as the gated run.
  { file: "evals/runs/archive/outcome-2026-12-09.json", bot: BOT.d, botPath: "evals/runs/outcome-2026-12-09.json" },
  { file: "evals/runs/archive/outcome-2026-12-09T1410Z-weekly-metrics-review.json", bot: BOT.g, botPath: "evals/runs/outcome-2026-12-09T1410Z-meeting-to-actions_weekly-metrics-review.json", onlyTasks: WMR, onlySkill: "weekly-metrics-review" },
  // Moved to archive/ (same file names) when v3.1.1 changed three descriptions and the routers were run again.
  { file: "evals/runs/archive/trigger-2026-12-09-claude-haiku-5-5.json", bot: BOT.h, botPath: "evals/runs/trigger-2026-12-09-claude-haiku-5-5.json" },
  { file: "evals/runs/archive/trigger-2026-12-09-claude-sonnet-5-5.json", bot: BOT.h, botPath: "evals/runs/trigger-2026-12-09-claude-sonnet-5-5.json" },
  { file: "evals/runs/archive/outcome-2026-12-09-round0.json", bot: BOT.a, botPath: "evals/runs/outcome-2026-12-09.json" },
  { file: "evals/runs/archive/outcome-2026-12-09T1340Z-weekly-metrics-review-round1.json", bot: BOT.e, botPath: "evals/runs/outcome-2026-12-09T1340Z-weekly-metrics-review.json" },
  { file: "evals/runs/archive/outcome-2026-12-09T1410Z-meeting-to-actions_weekly-metrics-review.json", bot: BOT.g, botPath: "evals/runs/outcome-2026-12-09T1410Z-meeting-to-actions_weekly-metrics-review.json" },
  { file: "evals/runs/archive/trigger-2026-12-09-claude-haiku-5-5-before-research-brief-fix.json", bot: BOT.a, botPath: "evals/runs/trigger-2026-12-09-claude-haiku-5-5.json" },
  { file: "evals/runs/archive/trigger-2026-12-09-claude-sonnet-5-5-before-research-brief-fix.json", bot: BOT.a, botPath: "evals/runs/trigger-2026-12-09-claude-sonnet-5-5.json" },
  { file: "evals/runs/archive/trigger-2026-12-09-claude-haiku-5-5-round0.json", bot: BOT.b, botPath: "evals/runs/trigger-2026-12-09-claude-haiku-5-5.json" },
  { file: "evals/runs/archive/trigger-2026-12-09-claude-sonnet-5-5-round0.json", bot: BOT.b, botPath: "evals/runs/trigger-2026-12-09-claude-sonnet-5-5.json" },
];

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x));
type Json = Record<string, unknown>;

/** The task ids of a record, for filtering. */
function restrict(f: Json, ids: readonly string[] | undefined, skill?: string): Json {
  if (!ids) return f;
  const keep = (x: unknown) => ids.includes((x as { taskId?: string; id?: string }).taskId ?? (x as { id?: string }).id ?? "");
  const out: Json = { ...f };
  for (const k of ["tasks", "outputs", "key", "verdicts", "checks", "leaks"]) if (Array.isArray(f[k])) out[k] = (f[k] as unknown[]).filter(keep);
  for (const k of ["taskSha256", "taskBodySha256"]) if (f[k]) out[k] = Object.fromEntries(Object.entries(f[k] as Json).filter(([id]) => ids.includes(id)));
  if (skill && f.skillSha256) out.skillSha256 = Object.fromEntries(Object.entries(f.skillSha256 as Json).filter(([name]) => name === skill));
  return out;
}

let bad = 0;
for (const e of ENTRIES) {
  if (!existsSync(e.file)) {
    console.log(`${e.file}: MISSING locally`);
    bad++;
    continue;
  }
  let botBytes: Buffer;
  try {
    botBytes = execFileSync("git", ["show", `${e.bot}:${e.botPath}`], { maxBuffer: 64 * 1024 * 1024 });
  } catch {
    console.log(`${e.file}: bot commit ${e.bot} (${e.botPath}) not available: fetch the eval-run branches first`);
    bad++;
    continue;
  }
  const mine = readFileSync(join(e.file));
  const author = execFileSync("git", ["log", "-1", "--format=%an", e.bot], { encoding: "utf8" }).trim();
  const head = `${e.file}\n  bot commit ${e.bot} (author ${author}), file ${e.botPath}`;
  if (sha(mine) === sha(botBytes) && !e.onlyTasks) {
    console.log(`${head}\n  BYTE-IDENTICAL to the bot's file (sha256 ${sha(mine).slice(0, 16)})`);
    continue;
  }
  const a = restrict(JSON.parse(botBytes.toString("utf8")) as Json, e.onlyTasks, e.onlySkill);
  const b = JSON.parse(mine.toString("utf8")) as Json;
  const same: string[] = [];
  const diff: string[] = [];
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    if (k === "meta") {
      const ma = (a.meta ?? {}) as Json;
      const mb = (b.meta ?? {}) as Json;
      const mk = [...new Set([...Object.keys(ma), ...Object.keys(mb)])].sort().filter((x) => canon(ma[x]) !== canon(mb[x]));
      (mk.length ? diff : same).push(mk.length ? `meta (differs in: ${mk.join(", ")})` : "meta");
    } else (canon(a[k]) === canon(b[k]) ? same : diff).push(k + (a[k] === undefined ? " (only in committed)" : b[k] === undefined ? " (only in bot)" : ""));
  }
  console.log(`${head}${e.onlyTasks ? `\n  compared on tasks ${e.onlyTasks.join(", ")} only (the bot file is a two-skill run)` : ""}\n  NOT byte-identical. Identical fields: ${same.join(", ") || "none"}\n  Differing fields: ${diff.join("; ") || "none"}`);
  const core = ["picks", "outputs", "verdicts", "key"].filter((k) => k in a || k in b);
  const coreOk = core.every((k) => canon(a[k]) === canon(b[k]));
  console.log(`  ${core.join("/")} ${coreOk ? "IDENTICAL" : "DIFFER"}`);
  if (!coreOk) bad++;
}
process.exit(bad === 0 ? 0 : 1);
