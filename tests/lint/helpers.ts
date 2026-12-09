import type { CheckReport, Finding } from "../../src/types.ts";
import { lintSkills } from "../../src/lint/index.ts";
import { makeSkill } from "../scan/helpers.ts";

export { makeSkill, tempRoot } from "../scan/helpers.ts";

export const GOOD_DESC = "Formats weekly reports from CSV files into a short summary. Use when the user asks for a weekly report.";

/** Lint one skill built from a frontmatter block (without the --- lines), a body and extra files. */
export function lintSkill(frontmatter: string, body = "Instructions.\n", extra: Record<string, string | Buffer> = {}, name = "demo-skill"): CheckReport {
  return lintSkills(makeSkill({ "SKILL.md": `---\n${frontmatter}\n---\n${body}`, ...extra }, name));
}

export function lintBody(body: string, extra: Record<string, string | Buffer> = {}): CheckReport {
  return lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}`, body, extra);
}

export function ids(report: CheckReport): string[] {
  return report.findings.map((f) => f.ruleId);
}

export function rule(report: CheckReport, id: string): Finding[] {
  return report.findings.filter((f) => f.ruleId === id);
}
