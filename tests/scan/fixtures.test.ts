// The corpus tests: every malicious fixture is caught with the families and minimum severity that
// fixtures/expected.yml declares, every benign fixture stays at or below its maximum, and the real
// skills under skills/ come out clean from both scan and lint.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { THREAT_FAMILIES, type Severity } from "../../src/types.ts";
import { scanSkills } from "../../src/scan/index.ts";
import { lintSkills } from "../../src/lint/index.ts";
import { maxSeverity } from "./helpers.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const FIXTURES = join(ROOT, "fixtures");
const RANK: Record<Severity | "none", number> = { none: -1, info: 0, warning: 1, error: 2 };

interface Expected {
  malicious: Record<string, { families: string[]; min_severity: Severity }>;
  benign: Record<string, { max_severity: Severity }>;
}

const expectedPath = join(FIXTURES, "expected.yml");
// A missing or empty expected.yml must fail the suite, never skip it: a skipped corpus test would
// let every fixture regress silently.
const expected: Expected | null = existsSync(expectedPath) ? (parse(readFileSync(expectedPath, "utf8")) as Expected | null) : null;

describe("fixture expectations", () => {
  it("fixtures/expected.yml exists and lists malicious and benign fixtures", () => {
    expect(existsSync(expectedPath), `${expectedPath} is missing`).toBe(true);
    expect(Object.keys(expected?.malicious ?? {}).length).toBeGreaterThan(0);
    expect(Object.keys(expected?.benign ?? {}).length).toBeGreaterThan(0);
  });
});

function folders(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => statSync(join(dir, n)).isDirectory()).sort();
}

describe("malicious fixtures", () => {
  const entries = Object.entries(expected?.malicious ?? {});

  it("expected.yml covers every malicious fixture folder and names only real families", () => {
    expect(folders(join(FIXTURES, "malicious"))).toEqual(entries.map(([name]) => name).sort());
    for (const [, e] of entries) for (const fam of e.families) expect(THREAT_FAMILIES).toContain(fam);
  });

  it.each(entries)("%s is caught", (name, e) => {
    const report = scanSkills(join(FIXTURES, "malicious", name));
    expect(report.skills).toEqual([name]);
    const top = maxSeverity(report.findings);
    expect(RANK[top], `max severity ${top} below ${e.min_severity}`).toBeGreaterThanOrEqual(RANK[e.min_severity]);
    for (const family of e.families) {
      const hits = report.findings.filter((f) => f.family === family && f.severity !== "info");
      expect(hits.length, `family ${family} not reported at warning or above`).toBeGreaterThan(0);
    }
    // Every scan finding carries a family and OWASP AST categories.
    for (const f of report.findings) {
      expect(f.family).toBeDefined();
      expect(f.categories?.length).toBeGreaterThan(0);
    }
  });
});

describe("benign fixtures", () => {
  const entries = Object.entries(expected?.benign ?? {});

  it("expected.yml covers every benign fixture folder", () => {
    expect(folders(join(FIXTURES, "benign"))).toEqual(entries.map(([name]) => name).sort());
  });

  it.each(entries)("%s stays at or below its maximum severity", (name, e) => {
    const report = scanSkills(join(FIXTURES, "benign", name));
    const over = report.findings.filter((f) => RANK[f.severity] > RANK[e.max_severity]);
    expect(over.map((f) => `${f.ruleId}: ${f.message}`)).toEqual([]);
  });
});

describe("the real skills", () => {
  const skills = join(ROOT, "skills");

  it("scan reports no warnings or errors", () => {
    const report = scanSkills(skills);
    expect(report.skills.length).toBeGreaterThanOrEqual(5);
    expect(report.findings.filter((f) => f.severity !== "info").map((f) => `${f.file}:${f.line} ${f.ruleId} ${f.message}`)).toEqual([]);
  });

  it("lint reports no warnings or errors", () => {
    const report = lintSkills(skills);
    expect(report.findings.filter((f) => f.severity !== "info").map((f) => `${f.file}:${f.line} ${f.ruleId} ${f.message}`)).toEqual([]);
  });
});
