// The "agent" behind markscheme.yml. markscheme passes each case input in MARKSCHEME_INPUT (and on stdin).
// This script dispatches the input to real repo commands through the CLI and prints the verdict lines.
// It calls no model and needs no API key. Exit 0 means it produced an answer (which may say FAIL);
// exit 3 means it could not run at all (bad input, no run file).
//
// Inputs:
//   lint <path> | scan <path>          real skills: needs no errors and no warnings
//   fixture malicious <name>           scan fixtures/malicious/<name>, compare with fixtures/expected.yml
//   fixture benign <name>              scan fixtures/benign/<name>, compare with fixtures/expected.yml
//   trigger-report <model> <skill|macro>  latest evals/runs/trigger-<date>-<model>.json against F1 >= 0.8
//   outcome-report <skill>             newest evals/runs/outcome-*.json that measured the skill,
//                                      task-clustered bootstrap 95% lower bound of the with-skill win rate above 0.5
//   outcome-coverage                   every skill with tasks under evals/outcome/tasks has a fresh outcome run
// Both report commands pass --skills skills, so a run file that no longer matches the current skills fails.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import process from "node:process";
import type { CheckReport, TriggerReport } from "../src/types.ts";
import type { OutcomeReport } from "../src/evals/outcome/types.ts";
import { escapeUnsafe } from "../src/scan/text.ts";
import { judgeBenign, judgeClean, judgeCoverage, judgeMalicious, judgeOutcome, judgeStale, judgeTrigger, latestRunFile, newestOutcomeFor, parseExpected } from "../src/evals/suite.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const runsDir = process.env.EVALS_RUNS_DIR ?? join(root, "evals", "runs");

function cli(args: string[]): { stdout: string; stderr: string; code: number } {
  try {
    return { stdout: execFileSync(process.execPath, ["src/cli.ts", ...args], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 32 * 1024 * 1024 }), stderr: "", code: 0 };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    if (err.stdout) return { stdout: err.stdout, stderr: err.stderr ?? "", code: err.status ?? 1 };
    throw new Error(`skillcheck ${args.join(" ")} failed: ${(err.stderr ?? "").trim().slice(0, 300) || "no output"}`, { cause: e });
  }
}

function checkReport(cmd: "lint" | "scan", path: string): CheckReport {
  return JSON.parse(cli([cmd, path, "--format", "json", "--fail-on", "none"]).stdout) as CheckReport;
}

function noRunFile(what: string): never {
  console.log(`NO RUN FILE: there is no ${escapeUnsafe(what)} in evals/runs yet, so this check cannot run. See evals/README.md ("Reproducing the committed numbers").`);
  process.exit(3);
}

function latestTrigger(model: string): string {
  const name = existsSync(runsDir) ? latestRunFile(readdirSync(runsDir), "trigger", model) : null;
  return name ?? noRunFile(`trigger-<date>-${model}.json`);
}

function newestOutcomeName(skill: string): string | null {
  const files = (existsSync(runsDir) ? readdirSync(runsDir) : []).filter((n) => n.startsWith("outcome-") && n.endsWith(".json")).flatMap((name) => {
    try {
      const f = JSON.parse(readFileSync(join(runsDir, name), "utf8")) as { meta?: { date?: string }; tasks?: Array<{ skill?: string }> };
      return [{ name, date: f.meta?.date ?? "", skills: (f.tasks ?? []).map((t) => t.skill ?? "") }];
    } catch {
      return [];
    }
  });
  return newestOutcomeFor(files, skill);
}

function newestOutcome(skill: string): string {
  return newestOutcomeName(skill) ?? noRunFile(`outcome-*.json that measured ${skill}`);
}

/** Skills that have at least one task folder with a task.yml under evals/outcome/tasks. */
function measuredSkills(): string[] {
  const dir = join(root, "evals", "outcome", "tasks");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && readdirSync(join(dir, d.name), { withFileTypes: true }).some((t) => t.isDirectory() && existsSync(join(dir, d.name, t.name, "task.yml"))))
    .map((d) => d.name)
    .sort();
}

/** The stale-run message lines from stderr (exit 1 from --skills), or null when the CLI succeeded. */
function stale(r: { stderr: string; code: number }): string[] | null {
  if (r.code === 0) return null;
  if (r.code !== 1) throw new Error(`skillcheck exited ${r.code}: ${r.stderr.trim().slice(0, 300)}`);
  return r.stderr.split("\n").filter((l) => l.startsWith("FAIL:")).map((l) => l.slice(5).trim());
}

function main(): string[] {
  const input = (process.env.MARKSCHEME_INPUT ?? readFileSync(0, "utf8")).trim();
  const [cmd, a, b] = input.split(/\s+/);
  if ((cmd === "lint" || cmd === "scan") && a) return judgeClean(checkReport(cmd, a));
  if (cmd === "fixture" && a && b) {
    const expected = parseExpected(readFileSync(join(root, "fixtures", "expected.yml"), "utf8"));
    if (a === "malicious") {
      const want = expected.malicious[b];
      if (!want) throw new Error(`fixtures/expected.yml has no malicious.${b}`);
      return judgeMalicious(checkReport("scan", `fixtures/malicious/${b}`), want);
    }
    if (a === "benign") {
      const want = expected.benign[b];
      if (!want) throw new Error(`fixtures/expected.yml has no benign.${b}`);
      return judgeBenign(checkReport("scan", `fixtures/benign/${b}`), want);
    }
  }
  if (cmd === "trigger-report" && a && b) {
    const f = latestTrigger(a);
    const out = cli(["evals", "trigger", "report", "--run", join(runsDir, f), "--cases", "evals/trigger/cases.yml", "--skills", "skills", "--format", "json"]);
    const problems = stale(out);
    return problems ? judgeStale(f, problems) : judgeTrigger(JSON.parse(out.stdout) as TriggerReport, f, b);
  }
  if (cmd === "outcome-coverage") {
    const status = new Map<string, { file: string | null; problems: string[] }>();
    for (const skill of measuredSkills()) {
      const file = newestOutcomeName(skill);
      if (file === null) {
        status.set(skill, { file, problems: [] });
        continue;
      }
      const out = cli(["evals", "outcome", "report", "--run", join(runsDir, file), "--skills", "skills", "--skill", skill, "--format", "json"]);
      status.set(skill, { file, problems: stale(out) ?? [] });
    }
    return judgeCoverage(measuredSkills(), status);
  }
  if (cmd === "outcome-report" && a) {
    const f = newestOutcome(a);
    const out = cli(["evals", "outcome", "report", "--run", join(runsDir, f), "--skills", "skills", "--skill", a, "--format", "json"]);
    const problems = stale(out);
    return problems ? judgeStale(f, problems) : judgeOutcome(JSON.parse(out.stdout) as OutcomeReport, f, a);
  }
  throw new Error(`unrecognised input "${input}"`);
}

try {
  // Lines can quote strings from run files (ids, skill names, messages): escape terminal control characters.
  console.log(escapeUnsafe(main().join("\n"), { keepNewlines: true }));
} catch (e) {
  console.log(`AGENT ERROR: ${escapeUnsafe((e as Error).message, { keepNewlines: true })}`);
  process.exit(3);
}
