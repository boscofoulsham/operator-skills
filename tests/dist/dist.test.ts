import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { inflateRawSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { buildDist } from "../../src/dist/index.ts";
import { crc32, createZip } from "../../src/dist/zip.ts";

const tmps: string[] = [];
function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), "opskills-dist-"));
  tmps.push(d);
  return d;
}
afterAll(() => {
  for (const d of tmps) rmSync(d, { recursive: true, force: true });
});

interface ReadEntry {
  name: string;
  data: Buffer;
  crc: number;
  flags: number;
  method: number;
  dosDate: number;
  dosTime: number;
}

/** Minimal reader driven by the central directory; cross-checks the local header too. */
function readZip(buf: Buffer): ReadEntry[] {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  expect(eocd).toBeGreaterThanOrEqual(0);
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  expect(buf.readUInt32LE(eocd + 12) + p).toBe(eocd);
  const out: ReadEntry[] = [];
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const dosTime = buf.readUInt16LE(p + 12);
    const dosDate = buf.readUInt16LE(p + 14);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28);
    const xlen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString("utf8");
    expect(buf.readUInt32LE(lho)).toBe(0x04034b50);
    expect(buf.readUInt32LE(lho + 14)).toBe(crc);
    const lnlen = buf.readUInt16LE(lho + 26);
    const lxlen = buf.readUInt16LE(lho + 28);
    const start = lho + 30 + lnlen + lxlen;
    const body = buf.subarray(start, start + csize);
    const data = method === 8 ? inflateRawSync(body) : Buffer.from(body);
    expect(data.length).toBe(usize);
    out.push({ name, data, crc, flags, method, dosDate, dosTime });
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

function makeSkill(root: string, name: string, files: Record<string, string | Buffer>): string {
  const dir = join(root, name);
  for (const [rel, content] of Object.entries(files)) {
    const f = join(dir, rel);
    mkdirSync(join(f, ".."), { recursive: true });
    writeFileSync(f, content);
  }
  return dir;
}

const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");

describe("crc32", () => {
  it("matches known vectors", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
    expect(crc32(Buffer.from("The quick brown fox jumps over the lazy dog"))).toBe(0x414fa339);
  });
});

describe("createZip", () => {
  it("round trips names, bytes and CRCs, with UTF-8 flag and fixed timestamp", () => {
    const big = Buffer.from("hello world\n".repeat(2000));
    const bin = Buffer.from([0, 1, 2, 255, 254, 0, 7]);
    const entries = [
      { name: "a/b.txt", data: big },
      { name: "a/é-ü.md", data: Buffer.from("café") },
      { name: "a/empty", data: Buffer.alloc(0) },
      { name: "a/bin", data: bin },
    ];
    const zip = createZip(entries);
    const read = readZip(zip);
    expect(read.map((r) => r.name)).toEqual(entries.map((e) => e.name));
    read.forEach((r, i) => {
      expect(Buffer.compare(r.data, entries[i]!.data)).toBe(0);
      expect(r.crc).toBe(crc32(entries[i]!.data));
      expect(r.flags & 0x0800).toBe(0x0800);
      expect(r.dosTime).toBe(0);
      expect(r.dosDate).toBe(((2026 - 1980) << 9) | (1 << 5) | 1);
    });
    expect(read[0]!.method).toBe(8);
    expect(read[2]!.method).toBe(0);
  });

  it("is readable and valid for python's zipfile", () => {
    const dir = tmp();
    const zip = createZip([
      { name: "s/SKILL.md", data: Buffer.from("---\nname: s\n---\n".repeat(50)) },
      { name: "s/é.txt", data: Buffer.from("x") },
    ]);
    const p = join(dir, "t.zip");
    writeFileSync(p, zip);
    try {
      const listing = execFileSync("python3", ["-I", "-m", "zipfile", "-l", p], { encoding: "utf8" });
      expect(listing).toContain("s/SKILL.md");
      expect(listing).toContain("s/é.txt");
      const t = execFileSync("python3", ["-I", "-m", "zipfile", "-t", p], { encoding: "utf8" });
      expect(t).toContain("Done testing");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return; // python3 not installed
      throw e;
    }
  });

  it("rejects bad and duplicate names", () => {
    const d = Buffer.from("x");
    expect(() => createZip([{ name: "../x", data: d }])).toThrow(/invalid/);
    expect(() => createZip([{ name: "/x", data: d }])).toThrow(/invalid/);
    expect(() => createZip([{ name: "a\\b", data: d }])).toThrow(/invalid/);
    expect(() => createZip([{ name: "a", data: d }, { name: "a", data: d }])).toThrow(/duplicate/);
  });
});

describe("buildDist on a synthetic tree", () => {
  function tree(): string {
    const root = join(tmp(), "skills");
    makeSkill(root, "alpha", {
      "SKILL.md": "---\nname: alpha\ndescription: x\n---\nbody\n",
      "references/r.md": "ref\n",
      "scripts/run.py": "print(1)\n",
      ".hidden": "no",
      ".DS_Store": "no",
      "scripts/__pycache__/run.cpython-312.pyc": "no",
      "references/.secret/x.md": "no",
    });
    makeSkill(root, "beta", { "SKILL.md": "---\nname: beta\ndescription: y\n---\n" });
    mkdirSync(join(root, "alpha", "empty-dir"));
    mkdirSync(join(root, "not-a-skill"));
    return root;
  }

  it("writes per-skill zips, a bundle and SHA256SUMS with the right layout", () => {
    const root = tree();
    const out = join(tmp(), "out");
    const r = buildDist(root, out);
    expect(r.zips.map((z) => z.skill)).toEqual(["alpha", "beta"]);
    const alpha = readZip(readFileSync(join(out, "alpha.zip")));
    expect(alpha.map((e) => e.name)).toEqual(["alpha/SKILL.md", "alpha/references/r.md", "alpha/scripts/run.py"]);
    expect(alpha[0]!.data.toString()).toBe(readFileSync(join(root, "alpha", "SKILL.md"), "utf8"));
    expect(r.zips[0]!.files).toBe(3);
    expect(r.zips[0]!.bytes).toBe(readFileSync(r.zips[0]!.path).length);

    const bundle = readZip(readFileSync(r.bundle)).map((e) => e.name);
    expect(bundle).toEqual([...alpha.map((e) => e.name), "beta/SKILL.md"]);

    const sums = readFileSync(r.sums, "utf8").trim().split("\n");
    expect(sums.map((l) => l.split("  ")[1])).toEqual(["alpha.zip", "beta.zip", "operator-skills-all.zip"]);
    for (const l of sums) {
      const [h, f] = l.split("  ");
      expect(h).toBe(sha(readFileSync(join(out, f!))));
    }
    expect(readdirSync(out).sort()).toEqual(["SHA256SUMS", "alpha.zip", "beta.zip", "operator-skills-all.zip"]);
  });

  it("excludes dotfiles, __pycache__, .DS_Store and empty folders", () => {
    const out = join(tmp(), "out");
    buildDist(tree(), out);
    const names = readZip(readFileSync(join(out, "operator-skills-all.zip"))).map((e) => e.name);
    expect(names.some((n) => /(^|\/)\./.test(n))).toBe(false);
    expect(names.some((n) => n.includes("__pycache__"))).toBe(false);
    expect(names.some((n) => n.includes("empty-dir"))).toBe(false);
    expect(names.some((n) => n.includes("not-a-skill"))).toBe(false);
  });

  it("is deterministic: two builds give identical sha256", () => {
    const root = tree();
    const a = join(tmp(), "a");
    const b = join(tmp(), "b");
    buildDist(root, a);
    // different mtimes must not matter
    writeFileSync(join(root, "alpha", "SKILL.md"), readFileSync(join(root, "alpha", "SKILL.md")));
    buildDist(root, b);
    for (const f of readdirSync(a)) expect(sha(readFileSync(join(b, f)))).toBe(sha(readFileSync(join(a, f))));
  });

  it("stores the executable bit", () => {
    const root = tree();
    chmodSync(join(root, "alpha", "scripts", "run.py"), 0o755);
    const out = join(tmp(), "out");
    buildDist(root, out);
    const buf = readFileSync(join(out, "alpha.zip"));
    const text = buf.toString("latin1");
    expect(text).toContain("scripts/run.py");
    // find central entry for run.py and check the mode
    let p = buf.readUInt32LE(buf.length - 22 + 16);
    let mode = 0;
    for (let i = 0; i < 3; i++) {
      const nlen = buf.readUInt16LE(p + 28);
      if (buf.subarray(p + 46, p + 46 + nlen).toString().endsWith("run.py")) mode = buf.readUInt32LE(p + 38) >>> 16;
      p += 46 + nlen;
    }
    expect(mode & 0o777).toBe(0o755);
  });

  it("refuses symlinks with a clear error", () => {
    const root = tree();
    symlinkSync("/etc/hostname", join(root, "alpha", "references", "link.md"));
    expect(() => buildDist(root, join(tmp(), "out"))).toThrow(/refusing to package symlink: alpha\/references\/link\.md/);
  });

  it("throws when there are no skills", () => {
    const root = join(tmp(), "empty");
    mkdirSync(root);
    expect(() => buildDist(root, join(tmp(), "out"))).toThrow(/no skill folders/);
  });

  it("handles a skill with an empty file", () => {
    const root = join(tmp(), "skills");
    makeSkill(root, "z", { "SKILL.md": "---\nname: z\n---\n", "references/empty.md": "" });
    const out = join(tmp(), "out");
    buildDist(root, out);
    const e = readZip(readFileSync(join(out, "z.zip")));
    expect(e.find((x) => x.name === "z/references/empty.md")!.data.length).toBe(0);
  });
});

describe("real build of skills/", () => {
  const skillsRoot = resolve(import.meta.dirname, "../../skills");
  const out = join(tmp(), "real");
  const result = buildDist(skillsRoot, out);

  it("builds one zip per skill folder with <skill>/SKILL.md at depth 1", () => {
    const expected = readdirSync(skillsRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(result.zips.map((z) => z.skill)).toEqual(expected);
    for (const z of result.zips) {
      const entries = readZip(readFileSync(z.path));
      expect(entries.map((e) => e.name)).toContain(`${z.skill}/SKILL.md`);
      expect(entries.every((e) => e.name.startsWith(`${z.skill}/`))).toBe(true);
      expect(entries.length).toBe(z.files);
      for (const e of entries) {
        const src = readFileSync(join(skillsRoot, e.name));
        expect(Buffer.compare(src, e.data)).toBe(0);
        expect(e.crc).toBe(crc32(src));
      }
    }
  });

  it("bundle holds every skill folder at its root", () => {
    const names = readZip(readFileSync(result.bundle)).map((e) => e.name);
    for (const z of result.zips) expect(names).toContain(`${z.skill}/SKILL.md`);
  });
});
