// The README's quick start quotes outcome results and the commands that reproduce them. Run each command exactly as
// written and check it exits 0 and prints the quoted counts, so a missing flag or a stale number fails CI.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repo = join(import.meta.dirname, "..");
const readme = readFileSync(join(repo, "README.md"), "utf8");

function run(args: string[]): { code: number; out: string } {
  try {
    return { code: 0, out: execFileSync(process.execPath, ["src/cli.ts", ...args], { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    return { code: err.status ?? 1, out: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
}

/** `--run FILE ... ` shows `N wins, M losses, K ties` pairs from the quick-start notes. */
const quoted = [...readme.matchAll(/`(--run [^`]+)` shows `(\d+ wins, \d+ losses, \d+ ties)`/g)].map((m) => ({ args: (m[1] as string).trim().split(/\s+/), counts: m[2] as string }));

describe("README outcome commands", () => {
  it("quotes at least the original, rewritten and held-out runs", () => {
    expect(quoted.length).toBeGreaterThanOrEqual(3);
    expect(quoted.some((q) => q.args.includes("evals/outcome/tasks-heldout2"))).toBe(true);
  });

  it("the quick-start code block's outcome command reproduces the quoted counts", () => {
    const line = readme.split("\n").find((l) => l.startsWith("node src/cli.ts evals outcome report "));
    expect(line).toBeDefined();
    const r = run((line as string).replace(/^node src\/cli\.ts /, "").split(/\s+/));
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("25 wins, 5 losses, 30 ties");
    expect(r.out).toContain("23 wins, 2 losses, 35 ties");
  });

  for (const q of quoted) {
    it(`${q.args.join(" ")} exits 0 and shows ${q.counts}`, () => {
      const r = run(["evals", "outcome", "report", ...q.args]);
      expect(r.code, r.out).toBe(0);
      expect(r.out).toContain(q.counts);
    });
  }
});
