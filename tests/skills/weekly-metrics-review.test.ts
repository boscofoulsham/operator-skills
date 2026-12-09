import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, "..", "..", "skills", "weekly-metrics-review", "scripts", "metrics.py");
const fixture = (name: string) => join(here, "fixtures", "weekly-metrics-review", name);

type Metric = Record<string, unknown>;
type Output = {
  order: string;
  warnings: string[];
  first_label: string;
  last_label: string;
  latest_row_blank: string[];
  metrics: Metric[];
  derived: Metric[];
  skipped_columns: { column: string; reason: string; recent?: { label: string; text: string }[] }[];
  rules: Record<string, unknown>;
  error?: string;
};

function run(file: string, extra: string[] = []): Output {
  const out = execFileSync("python3", ["-I", script, fixture(file), ...extra], { encoding: "utf8" });
  return JSON.parse(out) as Output;
}
const byName = (o: Output, name: string) => o.metrics.find((m) => m.metric === name) as Metric;

describe("metrics.py", () => {
  it("computes change, trailing stats, z-score and anomaly flag on normal input", () => {
    const out = run("normal.csv");
    const s = byName(out, "signups");
    expect(s.latest).toBe(200);
    expect(s.previous).toBe(95);
    expect(s.abs_change).toBe(105);
    expect(s.pct_change).toBe(110.53);
    expect(s.trailing_mean).toBe(100);
    expect(s.trailing_stdev).toBe(7.9057);
    expect(s.z_score).toBe(12.65);
    expect(s.anomaly).toBe(true);
    expect(s.rule_triggered).toHaveLength(2);
    const r = byName(out, "revenue");
    expect(r.pct_change).toBe(0.2);
    expect(r.anomaly).toBe(false);
    expect(out.rules.pct_threshold).toBe(20);
  });

  it("honours threshold flags", () => {
    const out = run("normal.csv", ["--pct-threshold", "500", "--z-threshold", "50"]);
    expect(byName(out, "signups").anomaly).toBe(false);
  });

  it("tolerates blanks and reports a blank latest row", () => {
    const out = run("blanks.csv");
    const s = byName(out, "signups");
    expect(s.latest).toBe(14);
    expect(s.latest_label).toBe("W4");
    expect(s.latest_is_last_row).toBe(false);
    expect(s.rows_blank).toBe(2);
    expect(s.z_score).toBeNull();
    expect((s.notes as string[]).join(" ")).toMatch(/not in the last row/);
  });

  it("strips percent signs, thousands separators and currency symbols", () => {
    const out = run("formatted.csv");
    const mrr = byName(out, "mrr");
    expect(mrr.latest).toBe(15000);
    expect(mrr.previous).toBe(12600);
    expect(mrr.pct_change).toBe(19.05);
    expect(mrr.trailing_mean).toBe(12375);
    const conv = byName(out, "conversion");
    expect(conv.latest).toBe(2);
    expect(conv.pct_change).toBe(-48.72);
    expect(conv.anomaly).toBe(true);
  });

  it("handles a single row without crashing", () => {
    const out = run("single.csv");
    const s = byName(out, "signups");
    expect(s.latest).toBe(42);
    expect(s.previous).toBeNull();
    expect(s.pct_change).toBeNull();
    expect(s.z_score).toBeNull();
    expect(s.anomaly).toBe(false);
  });

  it("skips non-numeric columns and says why", () => {
    const out = run("nonnumeric.csv");
    expect(out.metrics.map((m) => m.metric)).toEqual(["signups"]);
    expect(out.skipped_columns).toHaveLength(1);
    expect(out.skipped_columns[0]?.column).toBe("notes");
  });

  it("reports an error for a missing file without throwing a traceback", () => {
    let stdout = "";
    try {
      execFileSync("python3", ["-I", script, fixture("does-not-exist.csv")], { encoding: "utf8" });
    } catch (e) {
      stdout = String((e as { stdout?: unknown }).stdout);
    }
    expect(JSON.parse(stdout).error).toMatch(/cannot read file/);
  });

  it("reverses newest-first input and says so", () => {
    const out = run("newest-first.csv");
    expect(out.order).toBe("reversed newest-first input");
    expect(out.first_label).toBe("2026-W01");
    expect(out.last_label).toBe("2026-W04");
    const s = byName(out, "signups");
    expect(s.latest).toBe(105);
    expect(s.latest_label).toBe("2026-W04");
    expect(s.previous).toBe(90);
    expect(out.warnings).toHaveLength(0);
  });

  it("detects oldest-first order from labels", () => {
    expect(run("normal.csv").order).toBe("oldest-first input");
    expect(run("blanks.csv").order).toBe("oldest-first input");
  });

  it("keeps file order and warns when labels give no order", () => {
    const out = run("unknown-labels.csv");
    expect(out.order).toBe("unknown, file order kept");
    expect(out.warnings.length).toBeGreaterThan(0);
    expect(out.warnings.join(" ")).toMatch(/order/);
    const s = byName(out, "signups");
    expect(s.latest).toBe(15);
    expect(s.latest_label).toBe("autumn");
  });

  it("outputs pp_change and is_rate for a percent column only", () => {
    const out = run("rate.csv");
    const churn = byName(out, "churn");
    expect(churn.is_rate).toBe(true);
    expect(churn.latest).toBe(4.6);
    expect(churn.previous).toBe(4.4);
    expect(churn.pp_change).toBe(0.2);
    expect(churn.pct_change).toBe(4.55);
    const signups = byName(out, "signups");
    expect(signups.is_rate).toBe(false);
    expect(signups).not.toHaveProperty("pp_change");
  });

  it("reports trailing min and max for context", () => {
    const s = byName(run("normal.csv"), "signups");
    expect(s.trailing_min).toBe(90);
    expect(s.trailing_max).toBe(110);
  });

  it("computes --ratio-pct as a rate with levels, pp_change and the parts behind it", () => {
    const out = run("funnel.csv", ["--ratio-pct", "activation_rate=activations/signups"]);
    expect(out.derived).toHaveLength(1);
    const a = out.derived[0] as Metric;
    expect(a.metric).toBe("activation_rate");
    expect(a.derived_from).toBe("activations / Signups * 100");
    expect(a.is_rate).toBe(true);
    expect(a.latest).toBe(42.0161);
    expect(a.previous).toBe(47.0476);
    expect(a.pp_change).toBe(-5.03);
    expect(a.latest_numerator).toBe(521);
    expect(a.latest_denominator).toBe(1240);
    expect(a.previous_numerator).toBe(494);
    expect(a.previous_denominator).toBe(1050);
    expect(a.trailing_n).toBe(4);
    expect((a.notes as string[]).join(" ")).toMatch(/1 row\(s\) with a zero denominator/);
    // the headline count rose while the rate fell
    expect(byName(out, "Signups").pct_change).toBe(18.1);
  });

  it("computes a plain --ratio and accepts several ratios", () => {
    const out = run("funnel.csv", ["--ratio", "cost_per_signup=spend/Signups", "--ratio-pct", "activation_rate=activations/Signups"]);
    expect(out.derived.map((d) => d.metric)).toEqual(["cost_per_signup", "activation_rate"]);
    const c = out.derived[0] as Metric;
    expect(c.is_rate).toBe(false);
    expect(c).not.toHaveProperty("pp_change");
    expect(c.latest).toBe(4.8387);
    expect(c.previous).toBe(4.9524);
    expect(c.pct_change).toBe(-2.3);
  });

  it("warns and skips a ratio that names an unknown or duplicate column", () => {
    const out = run("funnel.csv", ["--ratio", "x=refunds/Signups", "--ratio", "spend=spend/Signups"]);
    expect(out.derived).toHaveLength(0);
    expect(out.warnings.join(" ")).toMatch(/'x' skipped: no numeric column named 'refunds'/);
    expect(out.warnings.join(" ")).toMatch(/'spend' skipped: the name is already used/);
  });

  it("rejects a malformed ratio spec", () => {
    expect(() => execFileSync("python3", ["-I", script, fixture("funnel.csv"), "--ratio", "nonsense"], { encoding: "utf8", stdio: "pipe" })).toThrow();
  });

  it("keeps text columns as context with their recent values", () => {
    const out = run("funnel.csv");
    const notes = out.skipped_columns.find((c) => c.column === "notes");
    expect(notes?.recent?.map((r) => r.text)).toEqual(["tracking outage", "sale week", "launch"]);
  });

  it("shows a slow creep through the window start and the streak, even when no single week is flagged", () => {
    const out = run("creep.csv", ["--ratio-pct", "cancel_rate=cancellations/subscribers"]);
    const c = out.derived[0] as Metric;
    expect(c.latest).toBe(2.7);
    expect(c.pp_change).toBe(0.1);
    expect(c.anomaly).toBe(false);
    expect(c.start_label).toBe("2026-W01");
    expect(c.start).toBe(2);
    expect(c.pp_change_since_start).toBe(0.7);
    expect(c.pct_change_since_start).toBe(35);
    expect(c.streak).toBe(7);
    expect(c.streak_direction).toBe("up");
    const flat = byName(out, "subscribers");
    expect(flat.streak).toBe(0);
    expect(flat.streak_direction).toBeNull();
    expect(flat).not.toHaveProperty("pp_change_since_start");
    const short = run("creep.csv", ["--window", "3"]);
    expect(byName(short, "cancellations").start_label).toBe("2026-W05");
    expect(byName(short, "cancellations").pct_change_since_start).toBe(12.5);
  });

  it("uses the previous row's value for a prev: column, such as churn over opening MRR", () => {
    const out = run("creep.csv", ["--ratio-pct", "churn_rate=churned_mrr/prev:mrr", "--ratio", "x=churned_mrr/prev:nothing"]);
    expect(out.derived).toHaveLength(1);
    const c = out.derived[0] as Metric;
    expect(c.derived_from).toBe("churned_mrr / previous row of mrr * 100");
    expect(c.latest).toBe(3.0357);
    expect(c.latest_numerator).toBe(170);
    expect(c.latest_denominator).toBe(5600);
    expect(c.previous_denominator).toBe(5500);
    expect(c.rows_blank).toBe(1);
    expect(out.warnings.join(" ")).toMatch(/'x' skipped: no numeric column named 'prev:nothing'/);
  });

  it("flags a partial latest week, still detects order, and lists metrics blank in the last row", () => {
    const out = run("partial.csv");
    expect(out.order).toBe("oldest-first input");
    expect(out.warnings.join(" ")).toMatch(/partial week/);
    expect(out.latest_row_blank).toEqual(["refunds"]);
    expect(run("normal.csv").warnings).toHaveLength(0);
  });
});
