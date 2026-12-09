import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderRulesDoc } from "../../src/lint/docs.ts";
import { LINT_RULES } from "../../src/lint/index.ts";
import { SCAN_RULES } from "../../src/scan/index.ts";
import { SCAN_SOURCES } from "../../src/scan/sources.ts";

describe("docs/rules.md", () => {
  it("matches the rule definitions (regenerate with renderRulesDoc() if this fails)", () => {
    const committed = readFileSync(resolve(import.meta.dirname, "../../docs/rules.md"), "utf8");
    expect(committed).toBe(renderRulesDoc());
  });

  it("lists every rule and gives every scan rule a source", () => {
    const doc = renderRulesDoc();
    for (const r of [...LINT_RULES, ...SCAN_RULES]) expect(doc).toContain(`\`${r.id}\``);
    for (const r of SCAN_RULES) expect(SCAN_SOURCES[r.id], r.id).toBeTruthy();
    expect(Object.keys(SCAN_SOURCES).sort()).toEqual(SCAN_RULES.map((r) => r.id).sort());
  });
});
