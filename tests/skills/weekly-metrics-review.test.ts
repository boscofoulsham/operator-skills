import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, "..", "..", "skills", "weekly-metrics-review", "scripts", "metrics.py");
const fixture = (name: string) => join(here, "fixtures", "weekly-metrics-review", name);

type Metric = Record<string, unknown>;
type Output = { order: string; warnings: string[]; first_label: string; last_label: string; metrics: Metric[]; skipped_columns: { column: string; reason: string }[]; rules: Record<string, unknown>; error?: string };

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
});
