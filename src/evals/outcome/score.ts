// Verdict validation, unblinding, deterministic checks and the OutcomeReport. All pure given the run file.
import { z } from "zod";
import type { Condition, DimensionVerdict, OutcomeTask } from "../../types.ts";
import { EvalError, fmt, parseJsonLines } from "../util.ts";
import { meanPassAt1, passPowerK, wilsonInterval } from "./stats.ts";
import { runCheck } from "./tasks.ts";
import type { BlindKey, CheckResult, ConditionPair, OutcomeOutput, OutcomeReport, OutcomeRunFile, OutcomeSkillReport, Rate } from "./types.ts";

const verdictLine = z.strictObject({
  taskId: z.string().min(1),
  run: z.number().int().positive(),
  dimension: z.string().min(1),
  winner: z.enum(["A", "B", "tie"]),
  passA: z.boolean(),
  passB: z.boolean(),
  rationale: z.string().optional(),
});

/** Parses and validates a verdicts file against the tasks and blinding key: every (task, run, dimension) exactly once, no extras. */
export function validateVerdicts(text: string, label: string, tasks: readonly OutcomeTask[], key: readonly BlindKey[]): DimensionVerdict[] {
  const lines = parseJsonLines(text, verdictLine, label);
  const dims = new Map(tasks.map((t) => [t.id, new Set(t.dimensions.map((d) => d.id))]));
  const runs = new Set(key.map((k) => `${k.taskId}#${k.run}`));
  const seen = new Set<string>();
  const problems: string[] = [];
  const out: DimensionVerdict[] = [];
  for (const l of lines) {
    const id = `${l.taskId}/${l.run}/${l.dimension}`;
    if (!dims.has(l.taskId)) problems.push(`${id}: unknown task`);
    else if (!runs.has(`${l.taskId}#${l.run}`)) problems.push(`${id}: no such run`);
    else if (!dims.get(l.taskId)?.has(l.dimension)) problems.push(`${id}: unknown dimension`);
    else if (seen.has(id)) problems.push(`${id}: duplicate verdict`);
    else {
      seen.add(id);
      out.push(l.rationale === undefined ? { taskId: l.taskId, run: l.run, dimension: l.dimension, winner: l.winner, passA: l.passA, passB: l.passB } : { ...l });
    }
  }
  for (const k of key) {
    const t = tasks.find((x) => x.id === k.taskId);
    for (const d of t?.dimensions ?? []) if (!seen.has(`${k.taskId}/${k.run}/${d.id}`)) problems.push(`${k.taskId}/${k.run}/${d.id}: missing verdict`);
  }
  if (problems.length > 0) throw new EvalError(`invalid verdicts file ${label}:\n${problems.slice(0, 12).map((m) => `  - ${m}`).join("\n")}${problems.length > 12 ? `\n  ...and ${problems.length - 12} more` : ""}`);
  return out;
}

export function otherCondition(c: Condition): Condition {
  return c === "with-skill" ? "without-skill" : "with-skill";
}

/** Maps a blinded verdict to conditions using the key. */
export function unblind(v: DimensionVerdict, key: readonly BlindKey[]): { withPass: boolean; withoutPass: boolean; winner: Condition | "tie" } {
  const k = key.find((x) => x.taskId === v.taskId && x.run === v.run);
  if (!k) throw new EvalError(`no blinding key for ${v.taskId} run ${v.run}`);
  const aIsWith = k.A === "with-skill";
  return {
    withPass: aIsWith ? v.passA : v.passB,
    withoutPass: aIsWith ? v.passB : v.passA,
    winner: v.winner === "tie" ? "tie" : (v.winner === "A") === aIsWith ? "with-skill" : "without-skill",
  };
}

/** Runs every deterministic check from the tasks on every output. */
export function runAllChecks(tasks: readonly OutcomeTask[], outputs: readonly OutcomeOutput[]): CheckResult[] {
  const results: CheckResult[] = [];
  for (const o of outputs) {
    const task = tasks.find((t) => t.id === o.taskId);
    if (!task) continue;
    task.checks.forEach((c, index) => results.push({ taskId: o.taskId, run: o.run, condition: o.condition, index, type: c.type, value: c.value, pass: runCheck(c, o.text) }));
  }
  return results;
}

function rate(pass: number, total: number): Rate {
  return { pass, total, rate: total === 0 ? null : pass / total };
}

export function computeOutcomeReport(f: OutcomeRunFile): OutcomeReport {
  const bySkill = new Map<string, OutcomeRunFile["tasks"]>();
  for (const t of f.tasks) bySkill.set(t.skill, [...(bySkill.get(t.skill) ?? []), t]);
  const skills: OutcomeSkillReport[] = [];
  for (const [skill, tasks] of [...bySkill].sort((a, b) => a[0].localeCompare(b[0]))) {
    const ids = new Set(tasks.map((t) => t.id));
    const verdicts = f.verdicts.filter((v) => ids.has(v.taskId));
    let wins = 0;
    let losses = 0;
    let ties = 0;
    const dimTally = new Map<string, { w: [number, number]; wo: [number, number] }>();
    // pass flags per task per condition per run, starting true and cleared by any failed dimension or check
    const attempt = new Map<string, boolean>();
    const attemptKey = (taskId: string, run: number, c: Condition) => `${taskId}#${run}#${c}`;
    for (const k of f.key.filter((x) => ids.has(x.taskId))) for (const c of ["with-skill", "without-skill"] as const) attempt.set(attemptKey(k.taskId, k.run, c), true);
    for (const v of verdicts) {
      const u = unblind(v, f.key);
      if (u.winner === "with-skill") wins++;
      else if (u.winner === "without-skill") losses++;
      else ties++;
      const d = dimTally.get(v.dimension) ?? { w: [0, 0], wo: [0, 0] };
      d.w[1]++;
      d.wo[1]++;
      if (u.withPass) d.w[0]++;
      else attempt.set(attemptKey(v.taskId, v.run, "with-skill"), false);
      if (u.withoutPass) d.wo[0]++;
      else attempt.set(attemptKey(v.taskId, v.run, "without-skill"), false);
      dimTally.set(v.dimension, d);
    }
    const chk = { "with-skill": [0, 0], "without-skill": [0, 0] } as Record<Condition, [number, number]>;
    for (const c of f.checks.filter((x) => ids.has(x.taskId))) {
      chk[c.condition][1]++;
      if (c.pass) chk[c.condition][0]++;
      else attempt.set(attemptKey(c.taskId, c.run, c.condition), false);
    }
    const flagsFor = (c: Condition): boolean[][] =>
      tasks.map((t) => f.key.filter((k) => k.taskId === t.id).map((k) => attempt.get(attemptKey(t.id, k.run, c)) === true));
    const wFlags = flagsFor("with-skill");
    const woFlags = flagsFor("without-skill");
    const decisive = wins + losses;
    const pair = <T>(withSkill: T, withoutSkill: T): ConditionPair<T> => ({ withSkill, withoutSkill });
    skills.push({
      skill,
      tasks: tasks.length,
      runs: f.meta.runs,
      pairwise: { wins, losses, ties, winRate: decisive === 0 ? null : wins / decisive, wilson95: wilsonInterval(wins, decisive) },
      dimensions: [...dimTally].sort((a, b) => a[0].localeCompare(b[0])).map(([id, d]) => ({ id, ...pair(rate(d.w[0], d.w[1]), rate(d.wo[0], d.wo[1])) })),
      checks: pair(rate(...chk["with-skill"]), rate(...chk["without-skill"])),
      passK: pair(passPowerK(wFlags), passPowerK(woFlags)),
      meanPass1: pair(meanPassAt1(wFlags), meanPassAt1(woFlags)),
    });
  }
  return { skills };
}

const pct = (r: Rate) => (r.rate === null ? "n/a" : `${r.pass}/${r.total} (${(r.rate * 100).toFixed(0)}%)`);

export function formatOutcomeReport(r: OutcomeReport, meta?: OutcomeRunFile["meta"]): string {
  const out: string[] = [];
  if (meta) out.push(`Outcome eval, ${meta.date}. Outputs by ${meta.model}, judged by ${meta.judgeModel}, ${meta.runs} run(s) per task, method ${meta.method}.`, "");
  for (const s of r.skills) {
    const p = s.pairwise;
    out.push(`## ${s.skill} (${s.tasks} tasks, ${s.runs} runs each)`, "");
    out.push(
      `Pairwise, with-skill over without-skill, per dimension verdict: ${p.wins} wins, ${p.losses} losses, ${p.ties} ties. ` +
        (p.winRate === null ? "Win rate: n/a (no decisive verdicts)." : `Win rate ${fmt(p.winRate)} (Wilson 95% ${fmt(p.wilson95?.[0] ?? null)} to ${fmt(p.wilson95?.[1] ?? null)}).`),
      "",
    );
    out.push("| Dimension | With skill | Without skill |", "|---|---|---|");
    for (const d of s.dimensions) out.push(`| ${d.id} | ${pct(d.withSkill)} | ${pct(d.withoutSkill)} |`);
    out.push("", "| Measure | With skill | Without skill |", "|---|---|---|");
    out.push(`| Deterministic checks passed | ${pct(s.checks.withSkill)} | ${pct(s.checks.withoutSkill)} |`);
    out.push(`| pass^${s.runs} (tasks passing everything in all runs) | ${fmt(s.passK.withSkill)} | ${fmt(s.passK.withoutSkill)} |`);
    out.push(`| Mean pass@1 | ${fmt(s.meanPass1.withSkill)} | ${fmt(s.meanPass1.withoutSkill)} |`, "");
  }
  return out.join("\n");
}
