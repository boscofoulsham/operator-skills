// The README quotes outcome results and the commands that reproduce them. Run each command exactly as written and check
// it exits 0 and prints the quoted counts, so a missing flag, a moved run file or a stale number fails CI.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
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

/** `--run FILE ...` shows `N wins, M losses, K ties` pairs anywhere in the README. */
const quoted = [...readme.matchAll(/`(--run [^`]+)` shows `(\d+ wins, \d+ losses, \d+ ties)`/g)].map((m) => ({ args: (m[1] as string).trim().split(/\s+/), counts: m[2] as string }));

/** The quick start's sh block, and its outcome report lines. */
const quickStart = /## Quick start[^\n]*\n[\s\S]*?```sh\n([\s\S]*?)```/.exec(readme)?.[1] ?? "";
const blockLines = quickStart.split("\n").filter((l) => l.startsWith("node src/cli.ts evals outcome report "));
/** Item 4 of "What you should see": the counts it promises for those lines, in order. */
const item4 = readme.split("\n").find((l) => l.startsWith("4. ")) ?? "";
const item4Counts = [...item4.matchAll(/`(\d+ wins, \d+ losses, \d+ ties)`/g)].map((m) => m[1] as string);

/** The run files the CI gate reads: top-level outcome files and the held-out files outside archive/. */
const gated = [
  ...readdirSync(join(repo, "evals/runs")).filter((n) => n.startsWith("outcome-") && n.endsWith(".json")).map((n) => `evals/runs/${n}`),
  ...readdirSync(join(repo, "evals/runs/heldout")).filter((n) => /^heldout\d*-.*\.json$/.test(n)).map((n) => `evals/runs/heldout/${n}`),
];

describe("README outcome commands", () => {
  it("quotes a blind-set (heldout3) command for every measured skill", () => {
    for (const skill of ["investor-update", "meeting-to-actions", "weekly-metrics-review", "research-brief", "founder-outreach"]) {
      const blind = [...quoted.map((q) => q.args), ...blockLines.map((l) => l.split(/\s+/))].some((a) => a.includes("evals/outcome/tasks-heldout3") && a.some((x) => x.startsWith("evals/runs/heldout/heldout3-") && x.endsWith(`-${skill}.json`)));
      expect(blind, skill).toBe(true);
    }
    expect(quoted.some((q) => q.args.includes("evals/outcome/tasks-heldout2"))).toBe(true);
  });

  it("quotes a checked command for every run file the gate reads", () => {
    expect(gated.length).toBeGreaterThanOrEqual(10);
    const named = new Set([...quoted.map((q) => q.args), ...blockLines.map((l) => l.split(/\s+/))].flatMap((a) => a.filter((x) => x.startsWith("evals/runs/"))));
    for (const f of gated) expect(named.has(f), f).toBe(true);
  });

  it("names only run files that exist", () => {
    const paths = [...readme.matchAll(/evals\/runs\/[\w./-]+?\.json/g)].map((m) => m[0]);
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) expect(existsSync(join(repo, p)), p).toBe(true);
  });

  it("the quick-start code block's outcome commands reproduce the counts item 4 promises", () => {
    expect(blockLines.length).toBe(2);
    expect(item4Counts).toEqual(["28 wins, 4 losses, 22 ties", "28 wins, 2 losses, 36 ties"]);
    blockLines.forEach((line, i) => {
      const r = run(line.replace(/^node src\/cli\.ts /, "").split(/\s+/));
      expect(r.code, r.out).toBe(0);
      expect(r.out).toContain(item4Counts[i] as string);
    });
  });

  for (const q of quoted) {
    it(`${q.args.join(" ")} exits 0 and shows ${q.counts}`, () => {
      const r = run(["evals", "outcome", "report", ...q.args]);
      expect(r.code, r.out).toBe(0);
      expect(r.out).toContain(q.counts);
    });
  }
});
