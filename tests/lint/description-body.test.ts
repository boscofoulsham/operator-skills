import { describe, expect, it } from "vitest";
import { estimateTokens } from "../../src/lint/rules/body.ts";
import { GOOD_DESC, lintBody, lintSkill, rule } from "./helpers.ts";

const withDesc = (d: string) => lintSkill(`name: demo-skill\ndescription: ${d}`);

describe("description", () => {
  it("is required and must be a non-empty string up to 1024 characters", () => {
    expect(rule(lintSkill("name: demo-skill"), "lint/description-missing")).toHaveLength(1);
    expect(rule(lintSkill("name: demo-skill\ndescription: [a, b]"), "lint/description-missing")[0]?.message).toContain("must be a string");
    expect(rule(withDesc('""'), "lint/description-length")[0]?.message).toBe("description is empty");
    expect(rule(withDesc(`Use when x. ${"a".repeat(1020)}`), "lint/description-length")[0]?.message).toContain("max 1024");
    expect(rule(withDesc(`Use when x. ${"a".repeat(1000)}`), "lint/description-length")).toHaveLength(0);
  });

  it("rejects XML tags (error) and warns on other angle brackets", () => {
    expect(rule(withDesc("Formats <b>bold</b> reports. Use when asked."), "lint/description-xml")[0]?.severity).toBe("error");
    expect(rule(withDesc('"Formats reports with <instructions> inside. Use when asked."'), "lint/description-xml")[0]?.severity).toBe("error");
    expect(rule(withDesc("Compares values where a > b in reports. Use when asked."), "lint/description-xml")[0]?.severity).toBe("warning");
  });

  it("wants a trigger clause", () => {
    expect(rule(withDesc("Formats weekly reports from CSV files into a summary."), "lint/description-trigger")[0]?.severity).toBe("warning");
    for (const d of [
      GOOD_DESC,
      "Formats reports. Use for monthly summaries and board packs.",
      "Formats reports when the user mentions KPIs or dashboards.",
      "Formats reports. Use it whenever numbers need a narrative.",
    ]) {
      expect(rule(withDesc(d), "lint/description-trigger"), d).toHaveLength(0);
    }
    // A when_to_use field also counts (it is a separate warning as a non-spec key).
    expect(rule(lintSkill("name: demo-skill\ndescription: Formats weekly reports from CSV files into a summary.\nwhen_to_use: Weekly report requests."), "lint/description-trigger")).toHaveLength(0);
  });

  it("wants third person", () => {
    expect(rule(withDesc("I can help you format weekly reports. Use when asked."), "lint/description-person")[0]?.severity).toBe("warning");
    expect(rule(withDesc("You can use this to format weekly reports. Use when asked."), "lint/description-person")).toHaveLength(1);
    expect(rule(withDesc("Formats reports; you can use this for KPIs. Use when asked."), "lint/description-person")).toHaveLength(1);
    expect(rule(withDesc(GOOD_DESC), "lint/description-person")).toHaveLength(0);
  });

  it("warns on vague or very short descriptions", () => {
    expect(rule(withDesc("Helps with PDFs."), "lint/description-vague")[0]?.message).toContain("generic");
    expect(rule(withDesc("Cleans CSVs. Use when asked."), "lint/description-vague")[0]?.message).toContain("only");
  });

  it("warns when description and when_to_use exceed the Claude Code listing", () => {
    const r = lintSkill(`name: demo-skill\ndescription: Use when asked. ${"d".repeat(1000)}\nwhen_to_use: ${"w".repeat(600)}`);
    expect(rule(r, "lint/description-listing-length")[0]?.message).toContain("1,536");
  });
});

describe("body", () => {
  it("warns on an empty body", () => {
    expect(rule(lintBody("\n\n"), "lint/body-empty")).toHaveLength(1);
  });

  it("warns over 500 lines and points at line 501 of the body", () => {
    const r = lintBody("line\n".repeat(501));
    const f = rule(r, "lint/body-too-long")[0];
    expect(f?.severity).toBe("warning");
    expect(f?.line).toBe(5 + 500);
    expect(rule(lintBody("line\n".repeat(500)), "lint/body-too-long")).toHaveLength(0);
  });

  it("warns over about 5000 tokens and says it is an estimate", () => {
    const f = rule(lintBody(`${"word ".repeat(4100)}\n`), "lint/body-too-many-tokens")[0];
    expect(f?.message).toContain("estimate");
    expect(rule(lintBody(`${"word ".repeat(3900)}\n`), "lint/body-too-many-tokens")).toHaveLength(0);
    expect(estimateTokens("abcd".repeat(10))).toBe(10);
  });
});
