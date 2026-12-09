// Pure decision logic for the markscheme CI suite (evals/markscheme-agent.ts does the I/O).
// Each function returns lines for the agent to print; the suite's cases assert on "RESULT: PASS".
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import type { CheckReport, Severity, ThreatFamily } from "../types.ts";
import { THREAT_FAMILIES } from "../types.ts";
import type { OutcomeReport } from "./outcome/types.ts";
import type { TriggerReport } from "../types.ts";
import { EvalError } from "./util.ts";

const RANK: Record<Severity, number> = { info: 0, warning: 1, error: 2 };
const severity = z.enum(["error", "warning", "info"]);
const family = z.enum(THREAT_FAMILIES);

const expectedSchema = z.object({
  version: z.literal(1),
  malicious: z.record(z.string(), z.object({ families: z.array(family).min(1), min_severity: severity })),
  benign: z.record(z.string(), z.object({ max_severity: severity })),
});
export type Expected = z.infer<typeof expectedSchema>;

export function parseExpected(text: string): Expected {
  const r = expectedSchema.safeParse(parseYaml(text));
  if (!r.success) throw new EvalError(`fixtures/expected.yml: ${r.error.issues[0]?.path.join(".")} ${r.error.issues[0]?.message}`);
  return r.data;
}

export const maxSeverity = (r: CheckReport): Severity | null =>
  r.findings.reduce<Severity | null>((m, f) => (m === null || RANK[f.severity] > RANK[m] ? f.severity : m), null);

const result = (pass: boolean, why: string) => `RESULT: ${pass ? "PASS" : "FAIL"} (${why})`;

/** A malicious fixture passes when every expected family is reported and some finding reaches min_severity. */
export function judgeMalicious(report: CheckReport, want: { families: readonly ThreatFamily[]; min_severity: Severity }): string[] {
  const found = new Set(report.findings.map((f) => f.family).filter((f): f is ThreatFamily => f !== undefined));
  const lines = want.families.map((f) => `family ${f}: ${found.has(f) ? "caught" : "MISSING"}`);
  const top = maxSeverity(report);
  const missing = want.families.filter((f) => !found.has(f));
  const sevOk = top !== null && RANK[top] >= RANK[want.min_severity];
  lines.push(`highest severity: ${top ?? "none"} (needs at least ${want.min_severity})`);
  lines.push(result(missing.length === 0 && sevOk, missing.length ? `missing ${missing.join(", ")}` : sevOk ? "all expected families caught" : "severity too low"));
  return lines;
}

/** A benign fixture passes when nothing is reported above max_severity. */
export function judgeBenign(report: CheckReport, want: { max_severity: Severity }): string[] {
  const top = maxSeverity(report);
  const over = report.findings.filter((f) => RANK[f.severity] > RANK[want.max_severity]);
  return [
    `highest severity: ${top ?? "none"} (allowed up to ${want.max_severity})`,
    ...over.map((f) => `unexpected ${f.severity}: ${f.ruleId} ${f.file}${f.line ? `:${f.line}` : ""}`),
    result(over.length === 0, over.length === 0 ? "no false positive" : `${over.length} finding(s) above ${want.max_severity}`),
  ];
}

/** Lint or scan over real skills: no errors and no warnings. */
export function judgeClean(report: CheckReport): string[] {
  const c = report.counts;
  return [
    `skills: ${report.skills.join(", ") || "(none)"}`,
    `errors=${c.error} warnings=${c.warning} info=${c.info}`,
    ...report.findings.filter((f) => f.severity !== "info").map((f) => `${f.severity}: ${f.ruleId} ${f.file}${f.line ? `:${f.line}` : ""} ${f.message}`),
    result(report.skills.length > 0 && c.error === 0 && c.warning === 0, "no errors or warnings"),
  ];
}

/**
 * Latest run file by filename (names start with an ISO date, so a string sort is date order).
 * For trigger files named `trigger-<date>-<model>.json`, `model` selects the latest file of that model.
 */
export function latestRunFile(names: readonly string[], prefix: "trigger" | "outcome", model?: string): string | null {
  const rest = (n: string) => n.slice(prefix.length + 12); // after "<prefix>-YYYY-MM-DD-"
  const m = names.filter((n) => n.startsWith(`${prefix}-`) && n.endsWith(".json") && (model === undefined || rest(n) === `${model}.json`)).sort();
  return m.at(-1) ?? null;
}

/** Newest outcome run file (by meta.date, then name) that measured the skill. */
export function newestOutcomeFor(files: ReadonlyArray<{ name: string; date: string; skills: readonly string[] }>, skill: string): string | null {
  const m = files.filter((f) => f.skills.includes(skill)).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  return m.at(-1)?.name ?? null;
}

export function judgeTrigger(report: TriggerReport, file: string, skill: string | "macro", threshold = 0.8): string[] {
  const head = `run file: ${file}`;
  if (skill === "macro") return [head, `macro F1 ${report.macroF1.toFixed(3)} (needs ${threshold}), accuracy ${report.accuracy.toFixed(3)} over ${report.n} cases`, result(report.macroF1 >= threshold, "macro F1")];
  const s = report.perSkill.find((x) => x.skill === skill);
  if (!s) return [head, result(false, `skill ${skill} is not in the run`)];
  return [head, `${skill}: precision ${s.precision.toFixed(3)} recall ${s.recall.toFixed(3)} F1 ${s.f1.toFixed(3)} (needs ${threshold})`, result(s.f1 >= threshold, `${skill} F1`)];
}

/** The outcome gate: the lower end of the Wilson 95% interval for the tie-excluded win rate must be above 0.5. */
export function judgeOutcome(report: OutcomeReport, file: string, skill: string): string[] {
  const head = `run file: ${file}`;
  const s = report.skills.find((x) => x.skill === skill);
  if (!s) return [head, result(false, `${skill} was not measured in this run`)];
  const p = s.pairwise;
  const lower = p.wilson95?.[0] ?? null;
  return [
    head,
    `${skill}: with-skill won ${p.wins}, lost ${p.losses}, tied ${p.ties} of ${p.n}; win rate excluding ties ${p.winRate === null ? "n/a" : p.winRate.toFixed(3)}, Wilson 95% lower bound ${lower === null ? "n/a" : lower.toFixed(3)} (needs above 0.5)`,
    result(lower !== null && lower > 0.5, `${skill} Wilson lower bound`),
  ];
}

/** Verdict lines for a run file that no longer matches the current skills. Never a pass. */
export function judgeStale(file: string, problems: readonly string[]): string[] {
  return [`run file: ${file}`, ...problems, result(false, "run file does not match the current skills")];
}
