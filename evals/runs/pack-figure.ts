// Whole-pack figure: wins, losses and ties over every task of the given outcome run files, with the same
// task-clustered bootstrap interval the per-skill reports use.
//
//   node evals/runs/pack-figure.ts evals/runs/heldout/heldout5-*.json
import { readFileSync } from "node:fs";
import { clusteredBootstrapWinRate } from "../../src/evals/outcome/stats.ts";

interface RunFile {
  meta?: { seed?: number };
  key: Array<{ taskId: string; run: number; A: string }>;
  verdicts: Array<{ taskId: string; run: number; winner: string }>;
}

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("usage: node evals/runs/pack-figure.ts <outcome run file>...");
  process.exit(2);
}

const perTask = new Map<string, { wins: number; losses: number }>();
let wins = 0;
let losses = 0;
let ties = 0;
let seed = 7;
for (const file of files) {
  const run = JSON.parse(readFileSync(file, "utf8")) as RunFile;
  seed = run.meta?.seed ?? seed;
  const withIsA = new Map(run.key.map((k) => [`${k.taskId}|${String(k.run)}`, k.A === "with-skill"]));
  for (const v of run.verdicts) {
    const task = perTask.get(v.taskId) ?? { wins: 0, losses: 0 };
    perTask.set(v.taskId, task);
    if (v.winner === "tie") {
      ties += 1;
    } else if ((v.winner === "A") === withIsA.get(`${v.taskId}|${String(v.run)}`)) {
      task.wins += 1;
      wins += 1;
    } else {
      task.losses += 1;
      losses += 1;
    }
  }
}
const interval = clusteredBootstrapWinRate([...perTask.values()], seed);
const rate = wins + losses === 0 ? null : wins / (wins + losses);
console.log(
  `${String(perTask.size)} tasks: ${String(wins)} wins, ${String(losses)} losses, ${String(ties)} ties. ` +
    `Win rate, ties left out: ${rate === null ? "n/a" : rate.toFixed(3)}. ` +
    `Task-clustered bootstrap 95% interval: ${interval === null ? "n/a" : `${interval[0].toFixed(3)} to ${interval[1].toFixed(3)}`}.`,
);
