// evals/runs/pack-figure.ts prints the whole-pack figure for a set of outcome run files: wins, losses and ties over every task,
// and the same task-clustered bootstrap interval the per-skill reports use. The pre-registration of blind set 5 promised that
// figure whatever it showed, so the line it prints for the five gated blind-set-5 files is pinned here.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repo = join(import.meta.dirname, "..", "..");

function packFigure(files: string[]): { code: number; out: string; err: string } {
  try {
    return { code: 0, out: execFileSync(process.execPath, ["evals/runs/pack-figure.ts", ...files], { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }), err: "" };
  } catch (e) {
    const x = e as { status?: number; stdout?: string; stderr?: string };
    return { code: x.status ?? 1, out: x.stdout ?? "", err: x.stderr ?? "" };
  }
}

describe("evals/runs/pack-figure.ts", () => {
  it("prints the whole-pack figure for the five blind-set-5 run files", () => {
    const files = readdirSync(join(repo, "evals", "runs", "heldout")).filter((n) => /^heldout5-.*\.json$/.test(n)).sort().map((n) => join("evals", "runs", "heldout", n));
    expect(files.length).toBe(5);
    const r = packFigure(files);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toBe("25 tasks: 107 wins, 87 losses, 199 ties. Win rate, ties left out: 0.552. Task-clustered bootstrap 95% interval: 0.467 to 0.644.\n");
    // The totals are the five per-skill counts added up (pinned one by one in tests/readme.test.ts).
    expect([25 + 15 + 30 + 20 + 17, 17 + 17 + 12 + 27 + 14, 42 + 49 + 33 + 34 + 41]).toEqual([107, 87, 199]);
    // The counts and the win rate do not depend on the order of the files. The interval can move in the third decimal place, because
    // the bootstrap resamples the tasks in the order they were read, so the pinned line is for the files in name order, as the shell
    // expands evals/runs/heldout/heldout5-*.json.
    const reversed = packFigure([...files].reverse());
    expect(reversed.code, reversed.err).toBe(0);
    expect(reversed.out).toMatch(/^25 tasks: 107 wins, 87 losses, 199 ties\. Win rate, ties left out: 0\.552\. Task-clustered bootstrap 95% interval: 0\.4\d\d to 0\.6\d\d\.\n$/);
  });
  it("prints usage and exits 2 when no run file is given", () => {
    const r = packFigure([]);
    expect(r.code).toBe(2);
    expect(r.out).toBe("");
    expect(r.err).toContain("usage: node evals/runs/pack-figure.ts <outcome run file>...");
  });
});
