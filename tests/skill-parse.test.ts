// Tests for the lead's parser (src/skill/parse.ts). Known defects are written as it.fails so they
// document current behaviour and turn red once fixed.

import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findSkillDirs, loadSkills, parseSkill, splitFrontmatter } from "../src/skill/parse.ts";
import { makeSkill, tempRoot } from "./scan/helpers.ts";

const BOM = String.fromCharCode(0xfeff);

describe("splitFrontmatter", () => {
  it("splits frontmatter and body and reports where the body starts", () => {
    expect(splitFrontmatter("---\nname: a\n---\nbody\nmore")).toEqual({ fm: "name: a", body: "body\nmore", bodyStartLine: 4 });
  });

  it("handles CRLF, a byte-order mark and trailing spaces on the fences", () => {
    expect(splitFrontmatter("---\r\nname: a\r\n---  \r\nbody")).toEqual({ fm: "name: a", body: "body", bodyStartLine: 4 });
    expect(splitFrontmatter(`${BOM}---\nname: a\n---\nbody`).fm).toBe("name: a");
  });

  it("returns no frontmatter when it does not start on line 1 or never closes", () => {
    expect(splitFrontmatter("\n---\nname: a\n---\n").fm).toBeNull();
    expect(splitFrontmatter("---\nname: a\nbody").fm).toBeNull();
    expect(splitFrontmatter("---\nname: a\nbody").bodyStartLine).toBe(1);
    expect(splitFrontmatter("").fm).toBeNull();
  });

  it("allows empty frontmatter", () => {
    expect(splitFrontmatter("---\n---\nbody")).toEqual({ fm: "", body: "body", bodyStartLine: 3 });
  });
});

describe("parseSkill", () => {
  it("parses a skill folder, listing files sorted with forward slashes", () => {
    const root = makeSkill({
      "SKILL.md": "---\nname: demo-skill\ndescription: d\n---\n# Body\n",
      "references/b.md": "b",
      "references/a.md": "a",
      "scripts/run.py": "print(1)\n",
    });
    const s = parseSkill(join(root, "demo-skill"), root);
    expect(s.folderName).toBe("demo-skill");
    expect(s.skillMdPath).toBe("demo-skill/SKILL.md");
    expect(s.frontmatter).toEqual({ name: "demo-skill", description: "d" });
    expect(s.body).toBe("# Body\n");
    expect(s.bodyStartLine).toBe(5);
    expect(s.files.map((f) => f.path)).toEqual(["references/a.md", "references/b.md", "scripts/run.py", "SKILL.md"]);
    expect(s.files.find((f) => f.path === "scripts/run.py")?.bytes).toBe(9);
    expect(s.parseErrors).toEqual([]);
  });

  it("defaults the root to the parent folder", () => {
    const root = makeSkill({ "SKILL.md": "---\nname: demo-skill\ndescription: d\n---\n" });
    expect(parseSkill(join(root, "demo-skill")).skillMdPath).toBe("demo-skill/SKILL.md");
    expect(parseSkill(join(root, "demo-skill"), join(root, "demo-skill")).skillMdPath).toBe("SKILL.md");
  });

  it("records binary and oversized files without text", () => {
    const root = makeSkill({
      "SKILL.md": "---\nname: demo-skill\ndescription: d\n---\n",
      "assets/bin.dat": Buffer.from([1, 0, 2]),
      "assets/big.txt": "x".repeat(1024 * 1024 + 1),
    });
    const s = parseSkill(join(root, "demo-skill"));
    expect(s.files.find((f) => f.path === "assets/bin.dat")?.text).toBeNull();
    const big = s.files.find((f) => f.path === "assets/big.txt");
    expect(big?.text).toBeNull();
    expect(big?.bytes).toBe(1024 * 1024 + 1);
  });

  it("lists symlinks without following them", () => {
    const root = makeSkill({ "SKILL.md": "---\nname: demo-skill\ndescription: d\n---\n" });
    const outside = tempRoot();
    mkdirSync(join(outside, "dir"));
    writeFileSync(join(outside, "dir", "secret.txt"), "s");
    symlinkSync(join(outside, "dir"), join(root, "demo-skill", "linked"));
    const s = parseSkill(join(root, "demo-skill"));
    expect(s.symlinks).toEqual(["linked"]);
    expect(s.files.map((f) => f.path)).toEqual(["SKILL.md"]);
  });

  it("never throws on bad content and records parse errors", () => {
    const cases: [string, string][] = [
      ["# no frontmatter\n", "SKILL.md has no YAML frontmatter between --- lines at the top"],
      ["---\nname: [oops\n---\n", "frontmatter is not valid YAML"],
      ["---\n- a\n- b\n---\n", "frontmatter is not a YAML mapping"],
      ["---\njust a string\n---\n", "frontmatter is not a YAML mapping"],
      ["---\n---\n", "frontmatter is not a YAML mapping"],
      ["---\nname: a\nname: b\n---\n", "frontmatter is not valid YAML"],
    ];
    for (const [content, error] of cases) {
      const root = makeSkill({ "SKILL.md": content });
      const s = parseSkill(join(root, "demo-skill"));
      expect(s.frontmatter).toBeNull();
      expect(s.parseErrors.join("\n")).toContain(error);
    }
    const missing = parseSkill(join(makeSkill({ "README.md": "x" }), "demo-skill"));
    expect(missing.parseErrors).toEqual(["SKILL.md not found"]);
    expect(missing.raw).toBe("");
  });

  it("does not crash on a folder that does not exist", () => {
    const s = parseSkill(join(tempRoot(), "missing"));
    expect(s.parseErrors[0]).toMatch(/^cannot read directory/);
  });

  // Defect: when the 2000-file cap is hit inside a subfolder, every remaining entry of every
  // enclosing folder pushes the same error again.
  it.fails("reports the file cap once", () => {
    const root = tempRoot();
    const dir = join(root, "big");
    mkdirSync(join(dir, "a"), { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), "---\nname: big\ndescription: d\n---\n");
    for (let i = 0; i < 2001; i++) writeFileSync(join(dir, "a", `f${i}.txt`), "x");
    writeFileSync(join(dir, "b.txt"), "x");
    writeFileSync(join(dir, "c.txt"), "x");
    const s = parseSkill(dir);
    expect(s.parseErrors.filter((e) => e.startsWith("more than"))).toHaveLength(1);
  });

  // Defect: files sort before SKILL.md when their names start with an upper-case letter or digit,
  // so 2000 junk files in "AAA/" hide SKILL.md and scripts/ from every rule. The scanner reports
  // the truncation (scan/skill-unreadable) but cannot see past it.
  it.fails("lists SKILL.md even when a folder that sorts first holds 2000 files", () => {
    const root = tempRoot();
    const dir = join(root, "padded");
    mkdirSync(join(dir, "AAA"), { recursive: true });
    for (let i = 0; i < 2000; i++) writeFileSync(join(dir, "AAA", `f${i}.txt`), "x");
    writeFileSync(join(dir, "SKILL.md"), "---\nname: padded\ndescription: d\n---\n");
    expect(parseSkill(dir).files.some((f) => f.path === "SKILL.md")).toBe(true);
  });
});

describe("findSkillDirs and loadSkills", () => {
  it("returns the root itself when it holds SKILL.md", () => {
    const root = makeSkill({ "SKILL.md": "---\nname: demo-skill\ndescription: d\n---\n" });
    expect(findSkillDirs(join(root, "demo-skill"))).toEqual([join(root, "demo-skill")]);
  });

  it("returns child skill folders, sorted, skipping dot folders and files", () => {
    const root = makeSkill({ "SKILL.md": "---\n---\n" }, "b-skill");
    makeSkill({ "SKILL.md": "---\n---\n" }, "a-skill", root);
    makeSkill({ "SKILL.md": "---\n---\n" }, ".hidden", root);
    makeSkill({ "README.md": "x" }, "not-a-skill", root);
    writeFileSync(join(root, "file.txt"), "x");
    expect(findSkillDirs(root)).toEqual([join(root, "a-skill"), join(root, "b-skill")]);
    expect(findSkillDirs(root, true)).toEqual([join(root, "a-skill"), join(root, "b-skill"), join(root, "not-a-skill")]);
    expect(loadSkills(root).map((s) => s.folderName)).toEqual(["a-skill", "b-skill"]);
  });

  it("returns nothing for a missing path or a file", () => {
    const root = tempRoot();
    writeFileSync(join(root, "f"), "x");
    expect(findSkillDirs(join(root, "nope"))).toEqual([]);
    expect(findSkillDirs(join(root, "f"))).toEqual([]);
  });

  // Defect (security-relevant): a skill folder that is a symlink is skipped silently, although
  // some agents (Codex) follow symlinked skill folders. lint and scan report it separately.
  it.fails("does not silently skip a symlinked skill folder", () => {
    const real = makeSkill({ "SKILL.md": "---\nname: real\ndescription: d\n---\n" }, "real");
    const root = tempRoot();
    symlinkSync(join(real, "real"), join(root, "real"));
    expect(findSkillDirs(root, true)).toHaveLength(1);
  });
});
