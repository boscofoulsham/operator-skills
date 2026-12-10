// Whole-pack figure: wins, losses and ties over every task of the given outcome run files, with the same
// task-clustered bootstrap interval the per-skill reports use.
//
//   node evals/runs/pack-figure.ts evals/runs/heldout/heldout5-*.json
//
// Each file is read with the same validating loader and counted with the same code as `outcome report`.
// A task that appears in more than one file is an error, so passing a file twice cannot double-count.
// The tasks are put in id order before the bootstrap, so the interval does not depend on the order of the files.
// This script does not check that a run file matches the current skills or tasks: `outcome report --skills` does.
import { readOutcomeRunFile } from "../../src/evals/outcome/ops.ts";
import { computeOutcomeReport } from "../../src/evals/outcome/score.ts";
import { clusteredBootstrapWinRate } from "../../src/evals/outcome/stats.ts";

function fail(message: string, code: number): never {
  console.error(message);
  process.exit(code);
}

const files = process.argv.slice(2);
if (files.length === 0) fail("usage: node evals/runs/pack-figure.ts <outcome run file>...", 2);

const perTask = new Map<string, { wins: number; losses: number; file: string }>();
let wins = 0;
let losses = 0;
let ties = 0;
let seed = 7;
for (const file of files) {
  let run;
  try {
    run = readOutcomeRunFile(file);
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e), 1);
  }
  seed = run.meta.seed;
  for (const skill of computeOutcomeReport(run).skills) {
    for (const task of skill.pairwise.perTask) {
      const seen = perTask.get(task.taskId);
      if (seen !== undefined) fail(`task ${task.taskId} is in both ${seen.file} and ${file}: each task may be counted once`, 1);
      perTask.set(task.taskId, { wins: task.wins, losses: task.losses, file });
      wins += task.wins;
      losses += task.losses;
      ties += task.ties;
    }
  }
}
const inIdOrder = [...perTask.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, counts]) => counts);
const interval = clusteredBootstrapWinRate(inIdOrder, seed);
const rate = wins + losses === 0 ? null : wins / (wins + losses);
console.log(
  `${String(perTask.size)} tasks: ${String(wins)} wins, ${String(losses)} losses, ${String(ties)} ties. ` +
    `Win rate, ties left out: ${rate === null ? "n/a" : rate.toFixed(3)}. ` +
    `Task-clustered bootstrap 95% interval: ${interval === null ? "n/a" : `${interval[0].toFixed(3)} to ${interval[1].toFixed(3)}`}.`,
);
