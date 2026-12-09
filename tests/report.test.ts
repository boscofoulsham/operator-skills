import { describe, expect, it } from "vitest";
import type { CheckReport, Finding } from "../src/types.ts";
import { buildReport, exitCodeFor, formatText } from "../src/report.ts";

const f = (over: Partial<Finding>): Finding => ({
  ruleId: "scan/x",
  severity: "warning",
  message: "msg",
  skill: "a-skill",
  file: "a-skill/SKILL.md",
  ...over,
});

describe("buildReport", () => {
  it("sorts findings by skill, file, line, column, severity and counts them", () => {
    const r = buildReport("scan", "root", ["a-skill", "b-skill"], [
      f({ skill: "b-skill", file: "b-skill/SKILL.md", line: 1 }),
      f({ line: 9, column: 2, severity: "info" }),
      f({ line: 9, column: 2, severity: "error", ruleId: "scan/y" }),
      f({ line: 3 }),
    ]);
    expect(r.findings.map((x) => [x.skill, x.line, x.severity])).toEqual([
      ["a-skill", 3, "warning"],
      ["a-skill", 9, "error"],
      ["a-skill", 9, "info"],
      ["b-skill", 1, "warning"],
    ]);
    expect(r.counts).toEqual({ error: 1, warning: 2, info: 1 });
  });
});

describe("formatText", () => {
  const report: CheckReport = buildReport("scan", "skills", ["a-skill", "b-skill"], [
    f({ line: 12, column: 3, severity: "error", message: "downloaded content is piped into an interpreter", ruleId: "scan/pipe-to-shell", categories: ["AST01", "AST02"], evidence: "curl x | sh" }),
    f({ skill: "b-skill", file: "b-skill/SKILL.md", severity: "info", message: "external URL", ruleId: "scan/external-url" }),
  ]);

  it("prints eslint-style lines grouped by skill with a summary", () => {
    const out = formatText(report);
    expect(out).toBe(
      [
        "a-skill",
        "  a-skill/SKILL.md:12:3  error  downloaded content is piped into an interpreter  [scan/pipe-to-shell] (AST01, AST02)",
        "    evidence: curl x | sh",
        "",
        "b-skill",
        "  b-skill/SKILL.md  info  external URL  [scan/external-url]",
        "",
        "✖ scan: 2 problems (1 error, 0 warnings, 1 info) in 2 skills",
      ].join("\n"),
    );
  });

  it("prints a clean summary and supports colour", () => {
    expect(formatText(buildReport("lint", "r", ["one"], []))).toBe("✔ lint: no problems in 1 skill");
    const coloured = formatText(report, { color: true });
    expect(coloured).toContain("\u001b[31merror\u001b[0m");
    expect(formatText(report)).not.toContain("\u001b");
  });

  it("escapes control characters coming from scanned content", () => {
    const evil = buildReport("scan", "r", ["x"], [f({ message: "bad \u001b[2J", evidence: "\u001b]0;title\u0007", file: "x/\u202eevil.md" })]);
    const out = formatText(evil);
    for (const c of [0x07, 0x1b, 0x202e]) expect(out.includes(String.fromCharCode(c))).toBe(false);
    expect(out).toContain("\\u{1B}[2J");
  });
});

describe("exitCodeFor", () => {
  const warn = buildReport("lint", "r", [], [f({ severity: "warning" })]);
  const err = buildReport("scan", "r", [], [f({ severity: "error" })]);
  const info = buildReport("scan", "r", [], [f({ severity: "info" })]);

  it("fails at or above the threshold", () => {
    expect(exitCodeFor([warn], "error")).toBe(0);
    expect(exitCodeFor([warn], "warning")).toBe(1);
    expect(exitCodeFor([info, err], "error")).toBe(1);
    expect(exitCodeFor([info], "warning")).toBe(0);
    expect(exitCodeFor([err], "none")).toBe(0);
    expect(exitCodeFor([], "warning")).toBe(0);
  });
});
