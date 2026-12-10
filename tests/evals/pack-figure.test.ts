// evals/runs/pack-figure.ts prints the whole-pack figure for a set of outcome run files: wins, losses and ties over every task,
// and the same task-clustered bootstrap interval the per-skill reports use. The pre-registration of blind set 5 promised that
// figure whatever it showed, so the line it prints is pinned here for the pre-registered run (v3.1.0, in the archive), for the repeat
// on v3.1.1, and for the gated blind-set-5 files as they stand. The last is not a blind figure: research-brief's file in it is a
// third run, made after that skill was changed because of what blind set 5 showed.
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
    expect(r.out).toBe("25 tasks: 110 wins, 74 losses, 209 ties. Win rate, ties left out: 0.598. Task-clustered bootstrap 95% interval: 0.505 to 0.692.\n");
    // The totals are the five per-skill counts added up (pinned one by one in tests/readme.test.ts).
    expect([20 + 22 + 31 + 21 + 16, 15 + 20 + 10 + 15 + 14, 49 + 39 + 34 + 45 + 42]).toEqual([110, 74, 209]);
    // The counts and the win rate do not depend on the order of the files. The interval can move in the third decimal place, because
    // the bootstrap resamples the tasks in the order they were read, so the pinned line is for the files in name order, as the shell
    // expands evals/runs/heldout/heldout5-*.json.
    const reversed = packFigure([...files].reverse());
    expect(reversed.code, reversed.err).toBe(0);
    expect(reversed.out).toMatch(/^25 tasks: 110 wins, 74 losses, 209 ties\. Win rate, ties left out: 0\.598\. Task-clustered bootstrap 95% interval: 0\.[45]\d\d to 0\.6\d\d\.\n$/);
  });
  it("prints the whole-pack figure for the pre-registered run of blind set 5, now in the archive", () => {
    const dir = join("evals", "runs", "heldout", "archive");
    const files = readdirSync(join(repo, dir)).filter((n) => /^heldout5-2026-12-10T1510Z-[a-z-]+\.json$/.test(n) && !n.includes("before-misfile-fix")).sort().map((n) => join(dir, n));
    expect(files.length).toBe(5);
    const r = packFigure(files);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toBe("25 tasks: 107 wins, 87 losses, 199 ties. Win rate, ties left out: 0.552. Task-clustered bootstrap 95% interval: 0.467 to 0.644.\n");
  });
  it("prints the whole-pack figure for the repeat of blind set 5 on v3.1.1 (research-brief's file is in the archive)", () => {
    const stamp = "heldout5-2026-12-10T1630Z-";
    const gated = readdirSync(join(repo, "evals", "runs", "heldout")).filter((n) => n.startsWith(stamp)).sort().map((n) => join("evals", "runs", "heldout", n));
    const files = [...gated, join("evals", "runs", "heldout", "archive", `${stamp}research-brief.json`)];
    expect(files.length).toBe(5);
    const r = packFigure(files);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toBe("25 tasks: 111 wins, 84 losses, 198 ties. Win rate, ties left out: 0.569. Task-clustered bootstrap 95% interval: 0.478 to 0.667.\n");
  });
  it("refuses to count a task twice", () => {
    const file = join("evals", "runs", "heldout", "archive", "heldout5-2026-12-10T1510Z-research-brief.json");
    const r = packFigure([file, file]);
    expect(r.code).toBe(1);
    expect(r.out).toBe("");
    expect(r.err).toMatch(/task ho5-rb-01 is in both .* and .*: each task may be counted once/);
  });
  it("fails with a clear message, and no figure, on a file that is not an outcome run file", () => {
    const r = packFigure([join("evals", "claims.yml")]);
    expect(r.code).toBe(1);
    expect(r.out).toBe("");
    expect(r.err.trim().length).toBeGreaterThan(0);
    expect(r.err).not.toMatch(/\n\s+at /);
  });
  it("prints usage and exits 2 when no run file is given", () => {
    const r = packFigure([]);
    expect(r.code).toBe(2);
    expect(r.out).toBe("");
    expect(r.err).toContain("usage: node evals/runs/pack-figure.ts <outcome run file>...");
  });
});
