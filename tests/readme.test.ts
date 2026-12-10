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

const SKILLS = ["investor-update", "meeting-to-actions", "weekly-metrics-review", "research-brief", "founder-outreach"];
const BLIND_TASKS = "evals/outcome/tasks-heldout4";

/** The run files the CI gate reads: top-level outcome files (the development pool) and the held-out files outside archive/ (blind set 4). */
const gatedDev = readdirSync(join(repo, "evals/runs")).filter((n) => n.startsWith("outcome-") && n.endsWith(".json")).map((n) => `evals/runs/${n}`);
const gatedBlind = readdirSync(join(repo, "evals/runs/heldout")).filter((n) => /^heldout\d*-.*\.json$/.test(n)).map((n) => `evals/runs/heldout/${n}`);
const gated = [...gatedDev, ...gatedBlind];

/**
 * The verdict counts of every gated run file, pinned here: the README must quote these, and a run file swapped for another
 * fails this test even if the README is edited to match. One development-pool file and one blind-set file per skill.
 */
const COUNTS: Record<string, string> = {
  "evals/runs/outcome-2026-12-10T1040Z-investor-update.json": "53 wins, 3 losses, 94 ties",
  "evals/runs/outcome-2026-12-10T1040Z-meeting-to-actions.json": "39 wins, 6 losses, 114 ties",
  "evals/runs/outcome-2026-12-10T1040Z-weekly-metrics-review.json": "68 wins, 8 losses, 119 ties",
  "evals/runs/outcome-2026-12-10T1040Z-research-brief.json": "53 wins, 18 losses, 55 ties",
  "evals/runs/outcome-2026-12-10T1040Z-founder-outreach.json": "47 wins, 5 losses, 65 ties",
  "evals/runs/heldout/heldout4-2026-12-10T1040Z-investor-update.json": "23 wins, 13 losses, 51 ties",
  "evals/runs/heldout/heldout4-2026-12-10T1040Z-meeting-to-actions.json": "17 wins, 14 losses, 53 ties",
  "evals/runs/heldout/heldout4-2026-12-10T1040Z-weekly-metrics-review.json": "19 wins, 19 losses, 37 ties",
  "evals/runs/heldout/heldout4-2026-12-10T1040Z-research-brief.json": "22 wins, 23 losses, 36 ties",
  "evals/runs/heldout/heldout4-2026-12-10T1040Z-founder-outreach.json": "17 wins, 17 losses, 38 ties",
};

/** Every outcome report command the README quotes, as argument lists: the `--run ... shows ...` pairs and the quick-start lines. */
const commands = [...quoted.map((q) => q.args), ...blockLines.map((l) => l.replace(/^node src\/cli\.ts evals outcome report /, "").trim().split(/\s+/))];
/** The value that follows a flag in an argument list. */
const flag = (args: readonly string[], name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const isBlind = (args: readonly string[], skill?: string) =>
  flag(args, "--tasks") === BLIND_TASKS && /^evals\/runs\/heldout\/heldout4-[^/]+\.json$/.test(flag(args, "--run") ?? "") && (skill === undefined || (flag(args, "--run") as string).endsWith(`-${skill}.json`));
// A development-pool command reads the default tasks folder (evals/outcome/tasks), so it has no --tasks, or names that folder.
const isDev = (args: readonly string[], skill?: string) =>
  [undefined, "evals/outcome/tasks"].includes(flag(args, "--tasks")) && /^evals\/runs\/outcome-[^/]+\.json$/.test(flag(args, "--run") ?? "") && (skill === undefined || (flag(args, "--run") as string).endsWith(`-${skill}.json`));

describe("the gated run files", () => {
  it("are one development-pool file and one blind set 4 file per measured skill, with the pinned counts", () => {
    expect([...gated].sort()).toEqual(Object.keys(COUNTS).sort());
    for (const skill of SKILLS) {
      expect(gatedDev.filter((f) => f.endsWith(`-${skill}.json`)).length, `development pool ${skill}`).toBe(1);
      expect(gatedBlind.filter((f) => f.endsWith(`-${skill}.json`) && f.startsWith("evals/runs/heldout/heldout4-")).length, `blind set 4 ${skill}`).toBe(1);
    }
    // Each file, reported with the freshness check on, exits 0 and prints its pinned counts.
    for (const [file, counts] of Object.entries(COUNTS)) {
      const r = run(["evals", "outcome", "report", "--run", file, "--skills", "skills", ...(file.includes("/heldout/") ? ["--tasks", BLIND_TASKS] : [])]);
      expect(r.code, `${file}: ${r.out.slice(-400)}`).toBe(0);
      expect(r.out, file).toContain(counts);
    }
  });
});

describe("README outcome commands", () => {
  it("quotes a blind-set (heldout4) command for every measured skill", () => {
    for (const skill of SKILLS) expect(commands.some((a) => isBlind(a, skill)), skill).toBe(true);
  });

  it("quotes a development-pool command for every measured skill", () => {
    for (const skill of SKILLS) expect(commands.some((a) => isDev(a, skill)), skill).toBe(true);
  });

  it("quotes a checked command for every run file the gate reads", () => {
    expect(gated.length).toBeGreaterThanOrEqual(10);
    const named = new Set(commands.flatMap((a) => a.filter((x) => x.startsWith("evals/runs/"))));
    for (const f of gated) expect(named.has(f), f).toBe(true);
  });

  it("names only run files that exist", () => {
    const paths = [...readme.matchAll(/evals\/runs\/[\w./-]+?\.json/g)].map((m) => m[0]);
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) expect(existsSync(join(repo, p)), p).toBe(true);
  });

  it("the quick-start code block's outcome commands reproduce the counts item 4 promises", () => {
    // Two commands: one on blind set 4 and one on the development pool, each for a gated run file.
    expect(blockLines.length).toBe(2);
    const args = blockLines.map((l) => l.replace(/^node src\/cli\.ts /, "").trim().split(/\s+/));
    expect(args.filter((a) => isBlind(a)).length, "one blind set 4 command").toBe(1);
    expect(args.filter((a) => isDev(a)).length, "one development-pool command").toBe(1);
    // Item 4 promises exactly the pinned counts of those two files, in the order of the commands.
    expect(item4Counts).toEqual(args.map((a) => COUNTS[flag(a, "--run") as string]));
    args.forEach((a, i) => {
      const r = run(a);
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
