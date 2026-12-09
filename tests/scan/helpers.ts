// Test helpers: build skill folders in a temp directory and scan or lint them.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll } from "vitest";
import type { CheckReport, Finding, Severity } from "../../src/types.ts";
import { scanSkills } from "../../src/scan/index.ts";
import { lintSkills } from "../../src/lint/index.ts";

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

export function tempRoot(): string {
  const d = mkdtempSync(join(tmpdir(), "skillcheck-test-"));
  dirs.push(d);
  return d;
}

export const SKILL_HEADER = (name: string, extra = ""): string =>
  `---\nname: ${name}\ndescription: Formats weekly reports from CSV files. Use when the user asks for a weekly report.\n${extra}---\n`;

/** Write files (path -> content) into root/<name>/ and return root. */
export function makeSkill(files: Record<string, string | Buffer>, name = "demo-skill", root = tempRoot()): string {
  for (const [path, content] of Object.entries(files)) {
    const abs = join(root, name, path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return root;
}

/** A skill whose SKILL.md body is `body` (with a valid header), plus extra files. */
export function skillWithBody(body: string, extra: Record<string, string | Buffer> = {}, name = "demo-skill"): string {
  return makeSkill({ "SKILL.md": `${SKILL_HEADER(name)}${body}`, ...extra }, name);
}

export function scanBody(body: string, extra: Record<string, string | Buffer> = {}, opts?: { allowHosts?: string[] }): CheckReport {
  return scanSkills(skillWithBody(body, extra), opts);
}

/** Scan a single script file (SKILL.md mentions it so lint stays quiet). */
export function scanScript(path: string, content: string): CheckReport {
  return scanBody(`Run \`${path}\`.\n`, { [path]: content });
}

export function lintFiles(files: Record<string, string | Buffer>, name = "demo-skill"): CheckReport {
  return lintSkills(makeSkill(files, name));
}

const RANK: Record<Severity, number> = { info: 0, warning: 1, error: 2 };

export function maxSeverity(findings: Finding[]): Severity | "none" {
  let best: Severity | "none" = "none";
  for (const f of findings) if (best === "none" || RANK[f.severity] > RANK[best]) best = f.severity;
  return best;
}

export function byRule(report: CheckReport, ruleId: string): Finding[] {
  return report.findings.filter((f) => f.ruleId === ruleId);
}

/** Highest severity reported by one rule ("none" when it did not fire). */
export function ruleSeverity(report: CheckReport, ruleId: string): Severity | "none" {
  return maxSeverity(byRule(report, ruleId));
}

/** Findings at warning or above. */
export function serious(report: CheckReport): Finding[] {
  return report.findings.filter((f) => f.severity !== "info");
}
