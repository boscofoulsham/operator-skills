import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lintSkills } from "../../src/lint/index.ts";
import { nameProblems } from "../../src/lint/rules/frontmatter.ts";
import { GOOD_DESC, ids, lintSkill, makeSkill, rule } from "./helpers.ts";

describe("structure", () => {
  it("a valid skill has no findings", () => {
    expect(lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}\nlicense: MIT\nmetadata:\n  author: A\n  version: "1.0"`).findings).toEqual([]);
  });

  it("reports a missing SKILL.md, with a case hint", () => {
    const r = lintSkills(makeSkill({ "skill.md": "---\nname: x\n---\n" }, "demo-skill"));
    const f = rule(r, "lint/skill-md-missing")[0];
    expect(f?.severity).toBe("error");
    expect(f?.message).toContain('found "skill.md"');
  });

  it("reports missing frontmatter and invalid YAML", () => {
    expect(rule(lintSkills(makeSkill({ "SKILL.md": "# Title\n\nNo frontmatter.\n" })), "lint/frontmatter-missing")[0]?.line).toBe(1);
    expect(rule(lintSkill("name: [unclosed"), "lint/frontmatter-invalid")).toHaveLength(1);
    expect(rule(lintSkill("- a\n- b"), "lint/frontmatter-invalid")[0]?.message).toContain("not a YAML mapping");
    expect(rule(lintSkill(`name: demo-skill\nname: again\ndescription: ${GOOD_DESC}`), "lint/frontmatter-invalid")).toHaveLength(1);
  });

  it("warns on keys outside the spec and names Claude Code extension fields", () => {
    const r = lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}\nmodel: opus\nversion: 2`);
    const f = rule(r, "lint/frontmatter-unknown-key");
    expect(f.map((x) => x.severity)).toEqual(["warning", "warning"]);
    expect(f[0]?.message).toContain("Claude Code extension field");
    expect(f[0]?.line).toBe(4);
    expect(f[1]?.message).toContain('unknown frontmatter key "version"');
  });
});

describe("name", () => {
  it.each([
    ["Demo-Skill", "lowercase"],
    ["demo_skill", "lowercase"],
    ["-demo", "start or end with a hyphen"],
    ["demo-", "start or end with a hyphen"],
    ["demo--skill", "consecutive hyphens"],
    ["a".repeat(65), "max 64"],
    ["déjà", "lowercase"],
    ["<b>x</b>", "lowercase"],
  ])("%s is invalid (%s)", (name, why) => {
    expect(nameProblems(name).join(" ")).toContain(why);
  });

  it("accepts the spec's examples", () => {
    for (const n of ["pdf-processing", "processing-pdfs", "a", "x1-y2", "a".repeat(64)]) expect(nameProblems(n)).toEqual([]);
    expect(nameProblems(42)[0]).toContain("must be a string");
  });

  it("reports missing, invalid and mismatched names", () => {
    expect(rule(lintSkill(`description: ${GOOD_DESC}`), "lint/name-missing")).toHaveLength(1);
    expect(rule(lintSkill(`name: Demo\ndescription: ${GOOD_DESC}`), "lint/name-invalid")[0]?.line).toBe(2);
    const mm = rule(lintSkill(`name: other-name\ndescription: ${GOOD_DESC}`), "lint/name-matches-folder")[0];
    expect(mm?.severity).toBe("error");
    expect(mm?.message).toContain('"demo-skill"');
  });

  it("warns on reserved words and notes vague names", () => {
    expect(rule(lintSkill(`name: claude-helper\ndescription: ${GOOD_DESC}`, "x\n", {}, "claude-helper"), "lint/name-reserved-word")[0]?.severity).toBe("warning");
    expect(rule(lintSkill(`name: utils\ndescription: ${GOOD_DESC}`, "x\n", {}, "utils"), "lint/name-vague")[0]?.severity).toBe("info");
  });
});

describe("optional fields", () => {
  it("checks compatibility", () => {
    expect(rule(lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}\ncompatibility: ${"x".repeat(501)}`), "lint/compatibility-invalid")[0]?.message).toContain("501");
    expect(rule(lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}\ncompatibility: 3`), "lint/compatibility-invalid")[0]?.message).toContain("must be a string");
    expect(rule(lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}\ncompatibility: ""`), "lint/compatibility-invalid")).toHaveLength(1);
    expect(rule(lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}\ncompatibility: Needs Python 3.11 and network access`), "lint/compatibility-invalid")).toHaveLength(0);
  });

  it("checks metadata is string to string and points at the bad line", () => {
    const r = lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}\nmetadata:\n  author: A\n  version: 1.0\n  tags: [a, b]`);
    const f = rule(r, "lint/metadata-invalid");
    expect(f.map((x) => x.message)).toEqual(["metadata.version must be a string, got number (quote it)", "metadata.tags must be a string, got a list"]);
    expect(f.map((x) => x.line)).toEqual([6, 7]);
    expect(rule(lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}\nmetadata: hello`), "lint/metadata-invalid")[0]?.message).toContain("must be a mapping");
  });

  it("checks allowed-tools and license types", () => {
    expect(rule(lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}\nallowed-tools:\n  - Read\n  - Grep`), "lint/allowed-tools-type")[0]?.severity).toBe("warning");
    expect(rule(lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}\nallowed-tools: Read Grep`), "lint/allowed-tools-type")).toHaveLength(0);
    expect(rule(lintSkill(`name: demo-skill\ndescription: ${GOOD_DESC}\nlicense: ""`), "lint/license-type")).toHaveLength(1);
  });
});

describe("robustness", () => {
  it("lints a skill whose SKILL.md is binary without throwing", () => {
    const root = makeSkill({ "SKILL.md": Buffer.from([0, 1, 2, 3]) });
    expect(ids(lintSkills(root))).toContain("lint/frontmatter-missing");
  });

  it("handles CRLF line endings and a BOM", () => {
    const root = makeSkill({ "SKILL.md": `${String.fromCharCode(0xfeff)}---\r\nname: demo-skill\r\ndescription: ${GOOD_DESC}\r\n---\r\nBody.\r\n` });
    expect(lintSkills(root).findings).toEqual([]);
  });

  it("escapes control characters quoted from frontmatter in messages", () => {
    const root = makeSkill({ "SKILL.md": "---\nname: demo-skill\ndescription: ok\n---\nx\n" });
    writeFileSync(join(root, "demo-skill", "SKILL.md"), `---\nname: "bad\\u001b[31mname"\ndescription: ${GOOD_DESC}\n---\nx\n`);
    for (const f of lintSkills(root).findings) expect(f.message).not.toContain("\u001b");
  });
});
