// The README quotes outcome results and the commands that reproduce them. Run each command exactly as written and check
// it exits 0 and prints the quoted counts, so a missing flag, a moved run file or a stale number fails CI.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { devClaim, heldoutClaim, parseClaimsFile } from "../src/evals/suite.ts";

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
const BLIND_TASKS = "evals/outcome/tasks-heldout5";

/** The run files the CI gate reads: top-level outcome files (the development set) and the held-out files outside archive/ (blind set 5). */
const gatedDev = readdirSync(join(repo, "evals/runs")).filter((n) => n.startsWith("outcome-") && n.endsWith(".json")).map((n) => `evals/runs/${n}`);
const gatedBlind = readdirSync(join(repo, "evals/runs/heldout")).filter((n) => /^heldout\d*-.*\.json$/.test(n)).map((n) => `evals/runs/heldout/${n}`);
const gated = [...gatedDev, ...gatedBlind];

/**
 * The verdict counts of every gated run file, pinned here: the README must quote these, and a run file swapped for another
 * fails this test even if the README is edited to match. One development-set file and one blind set 5 file per skill, and the one
 * blind set 6 file, which is research-brief's.
 */
const COUNTS: Record<string, string> = {
  "evals/runs/outcome-2026-12-10T1630Z-investor-update.json": "28 wins, 1 losses, 58 ties",
  "evals/runs/outcome-2026-12-10T1630Z-meeting-to-actions.json": "23 wins, 9 losses, 52 ties",
  "evals/runs/outcome-2026-12-10T1630Z-weekly-metrics-review.json": "29 wins, 7 losses, 39 ties",
  "evals/runs/outcome-2026-12-10T1730Z-research-brief.json": "27 wins, 5 losses, 49 ties",
  "evals/runs/outcome-2026-12-10T1630Z-founder-outreach.json": "15 wins, 9 losses, 48 ties",
  "evals/runs/heldout/heldout5-2026-12-10T1630Z-investor-update.json": "20 wins, 15 losses, 49 ties",
  "evals/runs/heldout/heldout5-2026-12-10T1630Z-meeting-to-actions.json": "22 wins, 20 losses, 39 ties",
  "evals/runs/heldout/heldout5-2026-12-10T1630Z-weekly-metrics-review.json": "31 wins, 10 losses, 34 ties",
  "evals/runs/heldout/heldout5-2026-12-10T1730Z-research-brief.json": "21 wins, 15 losses, 45 ties",
  "evals/runs/heldout/heldout6-2026-12-10T1730Z-research-brief.json": "32 wins, 20 losses, 32 ties",
  "evals/runs/heldout/heldout5-2026-12-10T1630Z-founder-outreach.json": "16 wins, 14 losses, 42 ties",
};

/**
 * Blind set 5's first run, the pre-registered one, measured on v3.1.0 and now in the archive. The README shows it beside the
 * second run, so its counts are pinned too, and the README must quote a checked command for each file.
 */
const PREREGISTERED: Record<string, string> = {
  "evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-investor-update.json": "25 wins, 17 losses, 42 ties",
  "evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-meeting-to-actions.json": "15 wins, 17 losses, 49 ties",
  "evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-weekly-metrics-review.json": "30 wins, 12 losses, 33 ties",
  "evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-research-brief.json": "20 wins, 27 losses, 34 ties",
  "evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-founder-outreach.json": "17 wins, 14 losses, 41 ties",
};

/** Every outcome report command the README quotes, as argument lists: the `--run ... shows ...` pairs and the quick-start lines. */
const commands = [...quoted.map((q) => q.args), ...blockLines.map((l) => l.replace(/^node src\/cli\.ts evals outcome report /, "").trim().split(/\s+/))];
/** The value that follows a flag in an argument list. */
const flag = (args: readonly string[], name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const isBlind = (args: readonly string[], skill?: string) =>
  flag(args, "--tasks") === BLIND_TASKS && /^evals\/runs\/heldout\/heldout5-[^/]+\.json$/.test(flag(args, "--run") ?? "") && (skill === undefined || (flag(args, "--run") as string).endsWith(`-${skill}.json`));
// A development-set command reads the default tasks folder (evals/outcome/tasks), so it has no --tasks, or names that folder.
const isDev = (args: readonly string[], skill?: string) =>
  [undefined, "evals/outcome/tasks"].includes(flag(args, "--tasks")) && /^evals\/runs\/outcome-[^/]+\.json$/.test(flag(args, "--run") ?? "") && (skill === undefined || (flag(args, "--run") as string).endsWith(`-${skill}.json`));

describe("the gated run files", () => {
  it("are one development-set file and one blind set 5 file per measured skill, plus research-brief's blind set 6 file, with the pinned counts", () => {
    expect([...gated].sort()).toEqual(Object.keys(COUNTS).sort());
    for (const skill of SKILLS) {
      expect(gatedDev.filter((f) => f.endsWith(`-${skill}.json`)).length, `development set ${skill}`).toBe(1);
      expect(gatedBlind.filter((f) => f.endsWith(`-${skill}.json`) && f.startsWith("evals/runs/heldout/heldout5-")).length, `blind set 5 ${skill}`).toBe(1);
    }
    expect(gatedBlind.filter((f) => f.startsWith("evals/runs/heldout/heldout6-"))).toEqual(["evals/runs/heldout/heldout6-2026-12-10T1730Z-research-brief.json"]);
    // Each file, reported with the freshness check on, exits 0 and prints its pinned counts.
    for (const [file, counts] of Object.entries(COUNTS)) {
      // A held-out file's tasks folder follows from its name: heldout5-... is read against evals/outcome/tasks-heldout5.
      const set = /\/heldout\/(heldout\d+)-/.exec(file)?.[1];
      const r = run(["evals", "outcome", "report", "--run", file, "--skills", "skills", ...(set === undefined ? [] : ["--tasks", `evals/outcome/tasks-${set}`])]);
      expect(r.code, `${file}: ${r.out.slice(-400)}`).toBe(0);
      expect(r.out, file).toContain(counts);
    }
  }, 60_000);
});

describe("README outcome commands", () => {
  it("quotes a blind-set (heldout5) command for every measured skill", () => {
    for (const skill of SKILLS) expect(commands.some((a) => isBlind(a, skill)), skill).toBe(true);
  });

  it("quotes a development-set command for every measured skill", () => {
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
    // Two commands: one on blind set 5 and one on the development set, each for a gated run file.
    expect(blockLines.length).toBe(2);
    const args = blockLines.map((l) => l.replace(/^node src\/cli\.ts /, "").trim().split(/\s+/));
    expect(args.filter((a) => isBlind(a)).length, "one blind set 5 command").toBe(1);
    expect(args.filter((a) => isDev(a)).length, "one development-set command").toBe(1);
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

describe("the pre-registered run of blind set 5", () => {
  it("is quoted in the README, file by file, with its pinned counts", () => {
    for (const [file, counts] of Object.entries(PREREGISTERED)) {
      const q = quoted.find((x) => flag(x.args, "--run") === file);
      expect(q, `the README quotes no command for ${file}`).toBeDefined();
      expect(q?.counts, file).toBe(counts);
      expect(flag(q?.args ?? [], "--tasks"), file).toBe(BLIND_TASKS);
    }
  });
});

/** The rows of the markdown table whose header line starts with `headerStart`, as trimmed cells, with the header's own cells first. */
function table(headerStart: string): { header: string[]; rows: string[][] } {
  const lines = readme.split("\n");
  const at = lines.findIndex((l) => l.startsWith(headerStart));
  expect(at, `no table starting "${headerStart}"`).toBeGreaterThanOrEqual(0);
  const cells = (l: string) => l.split("|").slice(1, -1).map((c) => c.trim());
  const rows: string[][] = [];
  for (let i = at + 2; i < lines.length && (lines[i] as string).startsWith("|"); i++) rows.push(cells(lines[i] as string));
  return { header: cells(lines[at] as string), rows };
}
/** The skill a table row is about: the first of the five names its first cell contains. */
const rowSkill = (row: readonly string[]) => SKILLS.find((s) => (row[0] ?? "").includes(s));
/** A claim cell as a claim level: "none (reported only)" is the README's wording for reported. */
const level = (cell: string) => (/reported/.test(cell) ? "reported" : cell);

describe("README claim levels", () => {
  const claims = parseClaimsFile(readFileSync(join(repo, "evals/claims.yml"), "utf8"));
  const LEVELS = ["uplift", "no-harm", "reported"];

  function check(headerStart: string, column: string, want: (skill: string) => string): void {
    const t = table(headerStart);
    const col = t.header.indexOf(column);
    expect(col, `"${headerStart}" has no "${column}" column`).toBeGreaterThanOrEqual(0);
    expect(t.rows.map(rowSkill).sort(), headerStart).toEqual([...SKILLS].sort());
    for (const row of t.rows) {
      const skill = rowSkill(row) as string;
      const got = level(row[col] ?? "");
      expect(LEVELS, `${headerStart} ${skill}: "${row[col]}"`).toContain(got);
      expect(got, `${headerStart} ${skill}`).toBe(want(skill));
    }
  }

  it("the blind set 5 table's claim column is what evals/claims.yml holds each skill to", () => {
    check("| Skill and version | Run 1", "Claim CI holds it to", (s) => heldoutClaim(claims, "heldout5", s));
  });
  it("the development-set table's claim column is what evals/claims.yml holds each skill to", () => {
    check("| Skill | Trigger F1", "Claim CI holds it to", (s) => devClaim(claims, s));
  });
  it("the claim table gives every level as evals/claims.yml has them", () => {
    check("| Skill | Development set | Blind set 5 |", "Development set", (s) => devClaim(claims, s));
    check("| Skill | Development set | Blind set 5 |", "Blind set 5", (s) => heldoutClaim(claims, "heldout5", s));
    // Blind set 6 has research-brief tasks only: its level for that skill, and no level for the others.
    const t = table("| Skill | Development set | Blind set 5 |");
    const col = t.header.indexOf("Blind set 6");
    expect(col).toBeGreaterThanOrEqual(0);
    for (const row of t.rows) expect(row[col], rowSkill(row)).toBe(rowSkill(row) === "research-brief" ? heldoutClaim(claims, "heldout6", "research-brief") : "not in this set");
  });
  it("the research-brief 3.2.0 table's claim column is what evals/claims.yml holds it to on each blind set", () => {
    const t = table("| research-brief 3.2.0 on |");
    const col = t.header.indexOf("Claim CI holds it to");
    expect(col).toBeGreaterThanOrEqual(0);
    expect(t.rows.length).toBe(2);
    const setOf = (row: readonly string[]) => (/^Blind set (\d)/.exec(row[0] ?? "")?.[1] ?? "");
    expect(t.rows.map(setOf)).toEqual(["6", "5"]);
    for (const row of t.rows) expect(level(row[col] ?? ""), row[0]).toBe(heldoutClaim(claims, `heldout${setOf(row)}`, "research-brief"));
  });
  it("every skill in evals/claims.yml is one of the five the README tables cover", () => {
    expect(Object.keys(claims.claims).sort()).toEqual([...SKILLS].sort());
    expect(Object.keys(claims.heldout).sort()).toEqual(["heldout5", "heldout6"]);
    expect(claims.heldout["heldout6"]).toEqual({ "research-brief": heldoutClaim(claims, "heldout6", "research-brief") });
    expect(Object.keys(claims.heldout["heldout5"] ?? {}).sort()).toEqual([...SKILLS].sort());
  });
});
