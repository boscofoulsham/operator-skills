// The "agent" behind markscheme.yml. markscheme passes each case input in MARKSCHEME_INPUT (and on stdin).
// This script dispatches the input to real repo commands through the CLI and prints the verdict lines.
// It calls no model and needs no API key. Exit 0 means it produced an answer (which may say FAIL);
// exit 3 means it could not run at all (bad input, no run file).
//
// The verdict is the LAST line, in a form only this script prints: `RESULT: PASS <case-hash>` or `RESULT: FAIL <case-hash>`,
// where case-hash is the first 8 hex digits of the sha256 of the case input. Every other string it prints (skill names,
// scan messages, decoded hidden text, run file ids) is untrusted: it is escaped (control, invisible and line characters,
// so it cannot start a new line) and any "RESULT:" in it is made inert, so it can never look like a verdict.
// markscheme.yml asserts that exact last line, with the case's own hash, and that "RESULT: FAIL" is absent.
//
// Inputs:
//   lint <path> | scan <path>          real skills: needs no errors and no warnings
//   fixture malicious <name>           scan fixtures/malicious/<name>, compare with fixtures/expected.yml
//   fixture benign <name>              scan fixtures/benign/<name>, compare with fixtures/expected.yml
//   trigger-report <model> <skill|macro>  latest evals/runs/trigger-<date>-<model>.json against F1 >= 0.8
//   outcome-report <skill>             newest evals/runs/outcome-*.json that measured the skill on the development set
//                                      (evals/outcome/tasks), held to the skill's development claim: `claims` in evals/claims.yml
//   lock-consistency                   no entry in evals/runs/inputs.lock.json disagrees with the hashes a run file records itself
//   outcome-coverage                   every skill with tasks under evals/outcome/tasks has a fresh outcome run
//   outcome-heldout <skill> <set>      newest evals/runs/heldout/<set>-*.json that measured the skill (set: heldout5 or heldout6,
//                                      tasks from evals/outcome/tasks-<set>), held to the skill's claim for that set:
//                                      `heldout.<set>` in evals/claims.yml
// Claim levels (see src/evals/suite.ts): uplift (bootstrap lower bound above 0.5), no-harm (quality checks at least as good with
// the skill, win rate at least 0.4) and reported (the numbers are printed and no quality claim is made). The development claim
// and the held-out claim are separate: a skill with no entry, on either, is held to uplift, the strictest level.
// Both report commands pass --skills skills, so a run file that no longer matches the current skills fails, whatever the claim.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import process from "node:process";
import type { CheckReport, TriggerReport } from "../src/types.ts";
import type { OutcomeReport } from "../src/evals/outcome/types.ts";
import { escapeUnsafe } from "../src/scan/text.ts";
import { lockConsistencyProblems, readLock } from "../src/evals/inputs.ts";
import { readOutcomeRunFile } from "../src/evals/outcome/ops.ts";
import { readTriggerRunFile } from "../src/evals/trigger/ops.ts";
import { devClaim, heldoutClaim, judgeBenign, judgeClean, judgeCoverage, judgeLockConsistency, judgeMalicious, judgeOutcome, judgeStale, judgeTrigger, latestRunFile, newestOutcomeFor, parseClaimsFile, parseExpected } from "../src/evals/suite.ts";
import type { ClaimsFile } from "../src/evals/suite.ts";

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

/** Makes an untrusted string safe to print inside one line: escapes control, invisible and line characters, then defuses any verdict marker. */
function sanitise(text: string): string {
  return escapeUnsafe(text).replace(/result\s*:/gi, "result(colon)");
}

/** The first 8 hex digits of the sha256 of the case input (trimmed): ties a verdict line to its own case. */
function caseHash(input: string): string {
  return createHash("sha256").update(input.trim()).digest("hex").slice(0, 8);
}

function noRunFile(what: string): never {
  console.log(`NO RUN FILE: there is no ${sanitise(what)} in evals/runs yet, so this check cannot run. See evals/README.md ("Reproducing the committed numbers").`);
  process.exit(3);
}

function latestTrigger(model: string): string {
  const name = existsSync(runsDir) ? latestRunFile(readdirSync(runsDir), "trigger", model) : null;
  return name ?? noRunFile(`trigger-<date>-${model}.json`);
}

/** evals/claims.yml. With no file there is no required run count and every skill is held to uplift on every set. */
function claimsFile(): Omit<ClaimsFile, "runs"> & { runs: number | undefined } {
  const path = join(root, "evals", "claims.yml");
  return existsSync(path) ? parseClaimsFile(readFileSync(path, "utf8")) : { runs: undefined, claims: {}, heldout: {} };
}

// The held-out sets the gate reads: tasks under evals/outcome/tasks-<set>, run files evals/runs/heldout/<set>-*.json.
// heldout5 is blind set 5 (all five skills). heldout6 is blind set 6: five research-brief tasks, written to test research-brief
// 3.2.0 after that skill was changed because of what blind set 5 showed. The former set heldout4 (blind set 4) is now the
// development set, evals/outcome/tasks, because the v3.1 skills were edited against it. The older sets (heldout, heldout2,
// heldout3) are retired with the older development tasks, under evals/outcome/tasks-retired. Their run files are in the archive
// folders and are not gated.
const HELDOUT_SETS = ["heldout5", "heldout6"] as const;

function newestOutcomeName(skill: string, dir = runsDir, prefix = "outcome-"): string | null {
  const files = (existsSync(dir) ? readdirSync(dir) : []).filter((n) => n.startsWith(prefix) && n.endsWith(".json")).flatMap((name) => {
    try {
      const f = JSON.parse(readFileSync(join(dir, name), "utf8")) as { meta?: { date?: string }; tasks?: Array<{ skill?: string }> };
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

let cached: string | undefined;
/** The case input: MARKSCHEME_INPUT, else stdin. Read once. */
function input(): string {
  cached ??= (process.env.MARKSCHEME_INPUT ?? readFileSync(0, "utf8")).trim();
  return cached;
}

function main(): string[] {
  const input_ = input();
  const [cmd, a, b] = input_.split(/\s+/);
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
  if (cmd === "lock-consistency") {
    const lock = readLock(join(runsDir, "inputs.lock.json"));
    if (lock === null) return noRunFile("inputs.lock.json");
    const ownOf = (name: string) => {
      // A superseded run file is moved to archive/, never deleted, so its lock entry still has a file to agree with.
      const path = [join(runsDir, name), join(runsDir, "archive", name)].find((p) => existsSync(p));
      if (path === undefined) return null;
      if (name.startsWith("trigger-")) return { casesSha256: readTriggerRunFile(path).casesSha256 };
      const f = readOutcomeRunFile(path);
      return { taskSha256: f.taskSha256, taskBodySha256: f.taskBodySha256 };
    };
    return judgeLockConsistency(Object.keys(lock.files).length, lockConsistencyProblems(lock, ownOf));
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
    if (problems) return judgeStale(f, problems);
    const claims = claimsFile();
    return judgeOutcome(JSON.parse(out.stdout) as OutcomeReport, f, a, devClaim(claims, a), claims.runs);
  }
  if (cmd === "outcome-heldout" && a && b) {
    if (!(HELDOUT_SETS as readonly string[]).includes(b)) throw new Error(`unknown held-out set "${b}" (expected ${HELDOUT_SETS.join(" or ")})`);
    const dir = join(runsDir, "heldout");
    const f = newestOutcomeName(a, dir, `${b}-`) ?? noRunFile(`heldout/${b}-*.json that measured ${a}`);
    const out = cli(["evals", "outcome", "report", "--run", join(dir, f), "--skills", "skills", "--tasks", join("evals", "outcome", `tasks-${b}`), "--skill", a, "--format", "json"]);
    const problems = stale(out);
    if (problems) return judgeStale(`heldout/${f}`, problems);
    const claims = claimsFile();
    return judgeOutcome(JSON.parse(out.stdout) as OutcomeReport, `heldout/${f}`, a, heldoutClaim(claims, b, a), claims.runs);
  }
  throw new Error(`unrecognised input "${input_}"`);
}

/** Turns a judge's lines (the last one is its own "RESULT: PASS|FAIL (why)") into the printed answer. */
function render(lines: string[], input: string): string {
  const last = lines.at(-1) ?? "";
  const pass = last.startsWith("RESULT: PASS");
  const why = last.replace(/^RESULT: (PASS|FAIL)\s*/, "");
  return [...lines.slice(0, -1).map(sanitise), `verdict: ${pass ? "pass" : "fail"} ${sanitise(why)}`, `RESULT: ${pass ? "PASS" : "FAIL"} ${caseHash(input)}`].join("\n");
}

try {
  console.log(render(main(), input()));
} catch (e) {
  console.log(`AGENT ERROR: ${sanitise((e as Error).message)}`);
  process.exit(3);
}
