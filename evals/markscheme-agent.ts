// The "agent" behind markscheme.yml. markscheme passes each case input in MARKSCHEME_INPUT (and on stdin).
// This script dispatches the input to real repo commands through the CLI and prints the verdict lines.
// It calls no model and needs no API key. Exit 0 means it produced an answer (which may say FAIL);
// exit 3 means it could not run at all (bad input, no run file).
//
// Inputs:
//   lint <path> | scan <path>          real skills: needs no errors and no warnings
//   fixture malicious <name>           scan fixtures/malicious/<name>, compare with fixtures/expected.yml
//   fixture benign <name>              scan fixtures/benign/<name>, compare with fixtures/expected.yml
//   trigger-report <skill|macro>       latest evals/runs/trigger-*.json against F1 >= 0.8
//   outcome-report <skill>             latest evals/runs/outcome-*.json, with-skill win rate > 0.5
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import process from "node:process";
import type { CheckReport, TriggerReport } from "../src/types.ts";
import type { OutcomeReport } from "../src/evals/outcome/types.ts";
import { judgeBenign, judgeClean, judgeMalicious, judgeOutcome, judgeTrigger, latestRunFile, parseExpected } from "../src/evals/suite.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const runsDir = process.env.EVALS_RUNS_DIR ?? join(root, "evals", "runs");

function cli(args: string[]): { stdout: string; code: number } {
  try {
    return { stdout: execFileSync(process.execPath, ["src/cli.ts", ...args], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 32 * 1024 * 1024 }), code: 0 };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    if (err.stdout) return { stdout: err.stdout, code: err.status ?? 1 };
    throw new Error(`skillcheck ${args.join(" ")} failed: ${(err.stderr ?? "").trim().slice(0, 300) || "no output"}`, { cause: e });
  }
}

function checkReport(cmd: "lint" | "scan", path: string): CheckReport {
  return JSON.parse(cli([cmd, path, "--format", "json", "--fail-on", "none"]).stdout) as CheckReport;
}

function latest(prefix: "trigger" | "outcome"): string {
  const name = existsSync(runsDir) ? latestRunFile(readdirSync(runsDir), prefix) : null;
  if (!name) {
    console.log(`NO RUN FILE: there is no evals/runs/${prefix}-*.json yet, so this check cannot run. See evals/README.md ("Reproducing the committed numbers").`);
    process.exit(3);
  }
  return name;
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
  if (cmd === "trigger-report" && a) {
    const f = latest("trigger");
    const out = cli(["evals", "trigger", "report", "--run", join(runsDir, f), "--cases", "evals/trigger/cases.yml", "--format", "json"]);
    return judgeTrigger(JSON.parse(out.stdout) as TriggerReport, f, a);
  }
  if (cmd === "outcome-report" && a) {
    // Outcome runs can cover a subset of skills (--skill), so use the newest run file that measured this one.
    latest("outcome");
    const files = readdirSync(runsDir).filter((n) => /^outcome-.*\.json$/.test(n)).sort().reverse();
    for (const f of files) {
      const report = JSON.parse(cli(["evals", "outcome", "report", "--run", join(runsDir, f), "--format", "json"]).stdout) as OutcomeReport;
      if (report.skills.some((x) => x.skill === a)) return judgeOutcome(report, f, a);
    }
    return judgeOutcome({ skills: [] }, files[0] ?? "none", a);
  }
  throw new Error(`unrecognised input "${input}"`);
}

try {
  console.log(main().join("\n"));
} catch (e) {
  console.log(`AGENT ERROR: ${(e as Error).message}`);
  process.exit(3);
}
