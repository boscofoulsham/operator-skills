import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_LINT_RULES, LINT_RULES, lintSkills } from "../../src/lint/index.ts";
import { GOOD_DESC, makeSkill, tempRoot } from "./helpers.ts";

describe("lintSkills", () => {
  it("reports a path with no skills as an error, so a typo cannot pass CI", () => {
    const r = lintSkills(join(tempRoot(), "does-not-exist"));
    expect(r.tool).toBe("lint");
    expect(r.skills).toEqual([]);
    expect(r.findings.map((f) => [f.ruleId, f.severity])).toEqual([["lint/no-skills-found", "error"]]);
    expect(r.counts).toEqual({ error: 1, warning: 0, info: 0 });
  });

  it("treats a child folder without SKILL.md beside real skills as a broken skill", () => {
    const root = makeSkill({ "SKILL.md": `---\nname: good-skill\ndescription: ${GOOD_DESC}\n---\nBody.\n` }, "good-skill");
    makeSkill({ "README.md": "not a skill" }, "stray-folder", root);
    const r = lintSkills(root);
    expect(r.skills).toEqual(["good-skill", "stray-folder"]);
    expect(r.findings.map((f) => [f.skill, f.ruleId])).toEqual([["stray-folder", "lint/skill-md-missing"]]);
  });

  it("reports a symlinked skill folder", () => {
    const real = makeSkill({ "SKILL.md": `---\nname: real\ndescription: ${GOOD_DESC}\n---\nBody.\n` }, "real");
    const root = tempRoot();
    symlinkSync(join(real, "real"), join(root, "real"));
    const r = lintSkills(root);
    expect(r.findings.map((f) => [f.ruleId, f.skill, f.severity])).toEqual([["lint/symlink", "real", "error"]]);
  });

  it("lints a single skill folder with paths relative to it", () => {
    const root = makeSkill({ "SKILL.md": `---\nname: other\ndescription: ${GOOD_DESC}\n---\nBody.\n` });
    const r = lintSkills(join(root, "demo-skill"));
    expect(r.findings[0]?.file).toBe("SKILL.md");
    expect(r.findings[0]?.ruleId).toBe("lint/name-matches-folder");
  });

  it("caps repeated findings of one rule in one file", () => {
    const links = Array.from({ length: 80 }, (_, i) => `[l${i}](references/missing-${i}.md)`).join("\n");
    const root = makeSkill({ "SKILL.md": `---\nname: demo-skill\ndescription: ${GOOD_DESC}\n---\n${links}\n` });
    const broken = lintSkills(root).findings.filter((f) => f.ruleId === "lint/link-broken");
    expect(broken).toHaveLength(51);
    expect(broken.some((f) => f.message.includes("further ones are not listed"))).toBe(true);
  });
});

describe("LINT_RULES", () => {
  it("lists every rule once with id, description and severity", () => {
    const ids = LINT_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of LINT_RULES) {
      expect(r.id).toMatch(/^lint\/[a-z0-9-]+$/);
      expect(r.description.length).toBeGreaterThan(10);
      expect(["error", "warning", "info"]).toContain(r.defaultSeverity);
    }
    for (const r of ALL_LINT_RULES) {
      expect(r.rationale.length).toBeGreaterThan(20);
      expect(r.source.length).toBeGreaterThan(3);
    }
  });

  it("covers the required checks", () => {
    const ids = new Set(LINT_RULES.map((r) => r.id));
    for (const id of [
      "lint/skill-md-missing",
      "lint/frontmatter-missing",
      "lint/frontmatter-invalid",
      "lint/frontmatter-unknown-key",
      "lint/name-invalid",
      "lint/name-matches-folder",
      "lint/name-reserved-word",
      "lint/description-length",
      "lint/description-xml",
      "lint/description-trigger",
      "lint/description-person",
      "lint/compatibility-invalid",
      "lint/metadata-invalid",
      "lint/allowed-tools-type",
      "lint/body-too-long",
      "lint/body-too-many-tokens",
      "lint/link-broken",
      "lint/link-absolute",
      "lint/link-escapes-skill",
      "lint/reference-depth",
      "lint/reference-toc",
      "lint/stray-file",
      "lint/symlink",
    ]) {
      expect(ids.has(id), id).toBe(true);
    }
  });
});
