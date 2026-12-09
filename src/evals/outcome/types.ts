// Types for the outcome eval: the committed run file and the report computed from it.
import type { Condition, DimensionVerdict, RunMeta } from "../../types.ts";

export interface OutcomeRunMeta extends RunMeta {
  /** Model that judged the blinded pairs. `RunMeta.model` is the model that wrote the outputs. */
  judgeModel: string;
  /** Runs per task per condition (k). */
  runs: number;
  /** API token totals for the run (spend guard). Absent for packet-mode runs. */
  usage?: { calls: number; inputTokens: number; outputTokens: number };
}

/** Which condition was shown as A for one blinded pair. B is the other. */
export interface BlindKey {
  taskId: string;
  run: number;
  A: Condition;
}

export interface OutcomeOutput {
  taskId: string;
  run: number;
  condition: Condition;
  /** Model output. Task data is fictional. */
  text: string;
}

export interface CheckResult {
  taskId: string;
  run: number;
  condition: Condition;
  /** Position of the check in task.yml. */
  index: number;
  type: string;
  value: string | number;
  pass: boolean;
}

/** Everything needed to recompute an OutcomeReport without a model: outputs, raw verdicts, the blinding key and check results. */
export interface OutcomeRunFile {
  meta: OutcomeRunMeta;
  tasks: Array<{ id: string; skill: string; dimensions: string[] }>;
  outputs: OutcomeOutput[];
  key: BlindKey[];
  verdicts: DimensionVerdict[];
  checks: CheckResult[];
}

export interface Rate {
  pass: number;
  total: number;
  /** pass / total, or null when total is 0 (never reported as 0 or 1 without evidence). */
  rate: number | null;
}

export interface ConditionPair<T> {
  withSkill: T;
  withoutSkill: T;
}

export interface OutcomeSkillReport {
  skill: string;
  tasks: number;
  runs: number;
  /** Counted per (task, run, dimension) verdict. Ties are reported separately and excluded from the win rate. */
  pairwise: {
    wins: number;
    losses: number;
    ties: number;
    /** wins / (wins + losses), or null if there were no decisive verdicts. */
    winRate: number | null;
    /** Wilson 95% interval for winRate, or null. Verdicts within a task are not independent, so treat it as optimistic. */
    wilson95: [number, number] | null;
  };
  /** Pass rate per rubric dimension id, pooled over tasks and runs. */
  dimensions: Array<{ id: string } & ConditionPair<Rate>>;
  /** Deterministic check pass rate pooled over tasks, runs and checks. */
  checks: ConditionPair<Rate>;
  /** Fraction of tasks where every dimension and every check passed in all k runs. */
  passK: ConditionPair<number | null>;
  /** Mean over all (task, run) attempts of "passed every dimension and every check". */
  meanPass1: ConditionPair<number | null>;
}

export interface OutcomeReport {
  skills: OutcomeSkillReport[];
}
