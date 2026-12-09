import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lintSkills } from "../../src/lint/index.ts";
import { GOOD_DESC, lintBody, makeSkill, rule } from "./helpers.ts";

describe("file references in SKILL.md", () => {
  it("accepts links, images and backtick paths that resolve", () => {
    const r = lintBody("See [guide](references/guide.md#usage), ![d](assets/d.png) and run `python3 scripts/run.py data.csv`.\n", {
      "references/guide.md": "# Guide\n",
      "assets/d.png": "png",
      "scripts/run.py": "print(1)\n",
    });
    expect(r.findings).toEqual([]);
  });

  it("reports broken links and backtick paths with line and column", () => {
    const r = lintBody("Intro.\n\nSee [guide](references/missing.md).\nRun `scripts/nope.py` then read references/also-missing.md.\n");
    const f = rule(r, "lint/link-broken");
    expect(f.map((x) => [x.line, x.column])).toEqual([
      [7, 13],
      [8, 6],
      [8, 33],
    ]);
    expect(f.every((x) => x.severity === "error")).toBe(true);
  });

  it("hints at case mismatches", () => {
    const r = lintBody("See [g](references/Guide.md).\n", { "references/guide.md": "x" });
    expect(rule(r, "lint/link-broken")[0]?.message).toContain("case-sensitive");
  });

  it("rejects absolute paths and escapes", () => {
    expect(rule(lintBody("See [x](/etc/passwd).\n"), "lint/link-absolute")).toHaveLength(1);
    expect(rule(lintBody("See [x](file:///tmp/x.md).\n"), "lint/link-absolute")).toHaveLength(1);
    expect(rule(lintBody("Run `/home/me/skills/demo/scripts/x.sh`.\n"), "lint/link-absolute")).toHaveLength(1);
    expect(rule(lintBody("See [x](../other-skill/SKILL.md).\n"), "lint/link-escapes-skill")).toHaveLength(1);
    expect(rule(lintBody("Run `../shared/x.sh`.\n"), "lint/link-escapes-skill")).toHaveLength(1);
    expect(rule(lintBody("See [x](references/../../x.md).\n"), "lint/link-escapes-skill")).toHaveLength(1);
  });

  it("warns on backslashes", () => {
    const r = lintBody("See [x](references\\guide.md).\n", { "references/guide.md": "x" });
    expect(rule(r, "lint/link-backslash")).toHaveLength(1);
    expect(rule(r, "lint/link-broken")).toHaveLength(0);
  });

  it("ignores URLs, anchors, placeholders, code blocks and unrelated backticks", () => {
    const r = lintBody(
      [
        "See [site](https://example.com/a.md), [top](#steps) and [mail](mailto:a@b.c).",
        "Run `python3 scripts/run.py path/to/file.csv`, `[missing: X]`, `references/*.md`, `owner: unassigned`.",
        "```python",
        "open('references/not-checked-in-python.md')",
        "```",
        "<!-- [hidden](references/nope.md) -->",
        "",
      ].join("\n"),
      { "scripts/run.py": "x" },
    );
    expect(r.findings).toEqual([]);
  });

  it("checks links in reference files relative to that file", () => {
    const r = lintBody("See [a](references/a.md).\n", { "references/a.md": "Back to [skill](../SKILL.md). See [b](b.md).\n", "references/b.md": "x" });
    expect(rule(r, "lint/link-broken")).toHaveLength(0);
    // ...and warns that b.md is a second level
    const depth = rule(r, "lint/reference-depth");
    expect(depth).toHaveLength(1);
    expect(depth[0]?.file).toBe("demo-skill/references/a.md");
    expect(depth[0]?.message).toContain("references/b.md");
  });

  it("does not warn about depth when SKILL.md links the deeper file too", () => {
    const r = lintBody("See [a](references/a.md) and [b](references/b.md).\n", { "references/a.md": "See [b](b.md).\n", "references/b.md": "x" });
    expect(rule(r, "lint/reference-depth")).toHaveLength(0);
  });

  it("notes long reference files without a table of contents", () => {
    const long = `# Ref\n\n${"line\n".repeat(120)}`;
    const toc = `# Ref\n\n## Contents\n- [A](#a)\n\n${"line\n".repeat(120)}`;
    const r = lintBody("See [a](references/a.md) and [b](references/b.md).\n", { "references/a.md": long, "references/b.md": toc });
    const f = rule(r, "lint/reference-toc");
    expect(f.map((x) => [x.file, x.severity])).toEqual([["demo-skill/references/a.md", "info"]]);
  });
});

describe("folder hygiene", () => {
  it("errors on symlinks", () => {
    const root = makeSkill({ "SKILL.md": `---\nname: demo-skill\ndescription: ${GOOD_DESC}\n---\nBody.\n` });
    symlinkSync("/etc/hosts", join(root, "demo-skill", "hosts"));
    mkdirSync(join(root, "demo-skill", "references"));
    symlinkSync("/etc", join(root, "demo-skill", "references", "etc"));
    const f = rule(lintSkills(root), "lint/symlink");
    expect(f.map((x) => [x.file, x.severity])).toEqual([
      ["demo-skill/hosts", "error"],
      ["demo-skill/references/etc", "error"],
    ]);
  });

  it("notes stray files and folders once", () => {
    const r = lintBody("Body.\n", { ".DS_Store": "x", "scripts/__pycache__/a.pyc": "x", "scripts/__pycache__/b.pyc": "x", "notes.md~": "x" });
    expect(rule(r, "lint/stray-file").map((f) => f.file)).toEqual(["demo-skill/.DS_Store", "demo-skill/notes.md~", "demo-skill/scripts/__pycache__"]);
  });

  it("warns on secret-looking files but not templates", () => {
    const r = lintBody("Body.\n", { ".env": "X=1", ".env.example": "X=", "assets/server.pem": "x", "credentials.json": "{}" });
    expect(rule(r, "lint/sensitive-file").map((f) => f.file)).toEqual(["demo-skill/.env", "demo-skill/assets/server.pem", "demo-skill/credentials.json"]);
  });

  it("notes scripts SKILL.md never mentions", () => {
    const r = lintBody("Run `scripts/used.py`.\n", { "scripts/used.py": "x", "scripts/unused.sh": "x", "scripts/__init__.py": "" });
    expect(rule(r, "lint/script-unreferenced").map((f) => f.file)).toEqual(["demo-skill/scripts/unused.sh"]);
  });
});
