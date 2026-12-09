// Reads skill folders from disk into ParsedSkill objects. Never follows symlinks and never throws
// on bad content: problems are recorded in parseErrors so lint rules can report them.
import { lstatSync, readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, relative, sep, basename, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import type { ParsedSkill, SkillFile } from "../types.ts";

const MAX_TEXT_BYTES = 1024 * 1024;
const MAX_FILES = 2000;

/** Split SKILL.md into frontmatter text and body. Frontmatter must start on line 1 with "---". */
export function splitFrontmatter(raw: string): { fm: string | null; body: string; bodyStartLine: number } {
  const text = raw.startsWith("﻿") ? raw.slice(1) : raw;
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return { fm: null, body: text, bodyStartLine: 1 };
  for (let i = 1; i < lines.length; i++) {
    if (lines[i]?.trim() === "---") {
      return { fm: lines.slice(1, i).join("\n"), body: lines.slice(i + 1).join("\n"), bodyStartLine: i + 2 };
    }
  }
  return { fm: null, body: text, bodyStartLine: 1 };
}

function isBinary(buf: Buffer): boolean {
  const n = Math.min(buf.length, 8192);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

function walk(dir: string, base: string, files: SkillFile[], symlinks: string[], errors: string[]): void {
  let entries: string[];
  try {
    entries = readdirSync(dir).sort();
  } catch (e) {
    errors.push(`cannot read directory ${relative(base, dir) || "."}: ${(e as Error).message}`);
    return;
  }
  for (const name of entries) {
    if (files.length >= MAX_FILES) {
      errors.push(`more than ${MAX_FILES} files; stopped listing`);
      return;
    }
    const abs = join(dir, name);
    const rel = relative(base, abs).split(sep).join("/");
    const st = lstatSync(abs);
    if (st.isSymbolicLink()) {
      symlinks.push(rel);
      continue;
    }
    if (st.isDirectory()) {
      walk(abs, base, files, symlinks, errors);
      continue;
    }
    if (!st.isFile()) continue;
    let text: string | null = null;
    if (st.size <= MAX_TEXT_BYTES) {
      const buf = readFileSync(abs);
      text = isBinary(buf) ? null : buf.toString("utf8");
    }
    files.push({ path: rel, bytes: st.size, text });
  }
}

/** Parse one skill folder. `root` is used only to make file paths in findings relative. */
export function parseSkill(dir: string, root: string = resolve(dir, "..")): ParsedSkill {
  const absDir = resolve(dir);
  const files: SkillFile[] = [];
  const symlinks: string[] = [];
  const parseErrors: string[] = [];
  walk(absDir, absDir, files, symlinks, parseErrors);
  files.sort((a, b) => a.path.localeCompare(b.path));

  const skillMd = files.find((f) => f.path === "SKILL.md");
  const raw = skillMd?.text ?? "";
  if (!skillMd) parseErrors.push("SKILL.md not found");

  const { fm, body, bodyStartLine } = splitFrontmatter(raw);
  let frontmatter: Record<string, unknown> | null = null;
  if (skillMd && fm === null) parseErrors.push("SKILL.md has no YAML frontmatter between --- lines at the top");
  if (fm !== null) {
    try {
      const parsed: unknown = parseYaml(fm, { uniqueKeys: true });
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) frontmatter = parsed as Record<string, unknown>;
      else parseErrors.push("frontmatter is not a YAML mapping");
    } catch (e) {
      parseErrors.push(`frontmatter is not valid YAML: ${(e as Error).message.split("\n")[0]}`);
    }
  }

  return {
    dir: absDir,
    folderName: basename(absDir),
    skillMdPath: relative(resolve(root), join(absDir, "SKILL.md")).split(sep).join("/"),
    raw,
    frontmatter,
    body,
    bodyStartLine,
    files,
    symlinks,
    parseErrors,
  };
}

/**
 * Find skill folders under a root. A folder counts as a skill if it holds SKILL.md. If the root
 * itself holds SKILL.md it is the only skill. Otherwise every direct child folder with a SKILL.md
 * is a skill, and so is every child folder that has no SKILL.md but sits alongside skills (so a
 * missing SKILL.md is reported rather than silently ignored) when `strict` is true.
 */
export function findSkillDirs(root: string, strict = false): string[] {
  const abs = resolve(root);
  if (!existsSync(abs) || !statSync(abs).isDirectory()) return [];
  if (existsSync(join(abs, "SKILL.md"))) return [abs];
  const out: string[] = [];
  for (const name of readdirSync(abs).sort()) {
    const child = join(abs, name);
    const st = lstatSync(child);
    if (!st.isDirectory() || name.startsWith(".")) continue;
    if (existsSync(join(child, "SKILL.md")) || strict) out.push(child);
  }
  return out;
}

/** Parse every skill under a root. */
export function loadSkills(root: string, strict = false): ParsedSkill[] {
  return findSkillDirs(root, strict).map((d) => parseSkill(d, root));
}
