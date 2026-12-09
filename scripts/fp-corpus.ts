#!/usr/bin/env node
// False-positive corpus: scan every skill folder under the given roots and print one row per skill
// (errors, warnings, the rule ids behind them) plus totals. Used to measure the scanner against
// real, trusted skills; see docs/false-positives.md.
//
//   node scripts/fp-corpus.ts <dir-of-skills>... [--json]
//
// Only counts and rule ids are printed, never file content.

import process from "node:process";
import { resolve } from "node:path";
import { findSkillDirs } from "../src/skill/parse.ts";
import { scanSkills } from "../src/scan/index.ts";
import { escapeUnsafe } from "../src/scan/text.ts";

interface Row {
  root: string;
  skill: string;
  errors: number;
  warnings: number;
  /** Rule id -> count, for findings at warning or above. */
  rules: Record<string, number>;
}

function scanRoot(root: string): Row[] {
  const rows: Row[] = [];
  for (const dir of findSkillDirs(root)) {
    const report = scanSkills(dir);
    const rules: Record<string, number> = {};
    let errors = 0;
    let warnings = 0;
    for (const f of report.findings) {
      if (f.severity === "info") continue;
      if (f.severity === "error") errors++;
      else warnings++;
      const key = `${f.ruleId}${f.severity === "error" ? "!" : ""}`;
      rules[key] = (rules[key] ?? 0) + 1;
    }
    rows.push({ root, skill: report.skills[0] ?? dir, errors, warnings, rules });
  }
  return rows;
}

function topRules(rules: Record<string, number>, n = 4): string {
  return Object.entries(rules)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([id, c]) => `${id.replace(/^scan\//, "")} x${c}`)
    .join(", ");
}

function main(argv: string[]): number {
  const json = argv.includes("--json");
  const roots = argv.filter((a) => a !== "--json");
  if (roots.length === 0) {
    process.stderr.write("usage: node scripts/fp-corpus.ts <dir-of-skills>... [--json]\n");
    return 2;
  }
  const rows = roots.flatMap((r) => scanRoot(resolve(r)));
  const totals = {
    skills: rows.length,
    withErrors: rows.filter((r) => r.errors > 0).length,
    withWarnings: rows.filter((r) => r.warnings > 0).length,
    clean: rows.filter((r) => r.errors === 0 && r.warnings === 0).length,
    errors: rows.reduce((n, r) => n + r.errors, 0),
    warnings: rows.reduce((n, r) => n + r.warnings, 0),
  };
  if (json) {
    process.stdout.write(`${JSON.stringify({ rows, totals }, null, 2)}\n`);
    return 0;
  }
  const width = Math.max(5, ...rows.map((r) => escapeUnsafe(r.skill).length));
  process.stdout.write(`${"skill".padEnd(width)}  errors  warnings  rules (! = error)\n`);
  for (const r of rows) {
    process.stdout.write(`${escapeUnsafe(r.skill).padEnd(width)}  ${String(r.errors).padStart(6)}  ${String(r.warnings).padStart(8)}  ${topRules(r.rules)}\n`);
  }
  const all: Record<string, number> = {};
  for (const r of rows) for (const [k, v] of Object.entries(r.rules)) all[k] = (all[k] ?? 0) + v;
  process.stdout.write(
    `\nTotal: ${totals.skills} skills; ${totals.errors} errors in ${totals.withErrors} skills; ${totals.warnings} warnings in ${totals.withWarnings} skills; ${totals.clean} clean\n`,
  );
  process.stdout.write(`Rules overall: ${topRules(all, 20) || "none"}\n`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
