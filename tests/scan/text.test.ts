import { describe, expect, it } from "vitest";
import {
  LineIndex,
  decodeTagChars,
  decodeVariationSelectors,
  extname,
  isInvisible,
  maskSecrets,
  printableRatio,
  safeEvidence,
} from "../../src/scan/text.ts";

const cp = (...c: number[]): string => String.fromCodePoint(...c);
const tagged = (s: string): string => [...s].map((c) => cp(0xe0000 + (c.codePointAt(0) ?? 0))).join("");

describe("LineIndex", () => {
  it("maps offsets to 1-based line and column", () => {
    const li = new LineIndex("ab\ncd\n\nef");
    expect(li.pos(0)).toEqual({ line: 1, column: 1 });
    expect(li.pos(1)).toEqual({ line: 1, column: 2 });
    expect(li.pos(3)).toEqual({ line: 2, column: 1 });
    expect(li.pos(6)).toEqual({ line: 3, column: 1 });
    expect(li.pos(7)).toEqual({ line: 4, column: 1 });
    expect(li.lineCount).toBe(4);
    expect(li.lineStart(2)).toBe(3);
  });

  it("clamps offsets past the end to the last line", () => {
    const li = new LineIndex("a\nb");
    expect(li.pos(100).line).toBe(2);
    expect(new LineIndex("").pos(0)).toEqual({ line: 1, column: 1 });
  });

  it("counts columns in UTF-16 code units (SARIF default)", () => {
    const li = new LineIndex(`${cp(0x1f600)}x`);
    expect(li.pos(2).column).toBe(3);
  });
});

describe("safeEvidence", () => {
  it("escapes invisible, bidi, tag and control characters", () => {
    const s = `a${cp(0x200b)}b${cp(0x202e)}c${cp(0xe0041)}d${cp(0x1b)}[31m${cp(0x7)}`;
    const out = safeEvidence(s);
    expect(out).toBe("a\\u{200B}b\\u{202E}c\\u{E0041}d\\u{1B}[31m\\u{7}");
    expect(isInvisible(0x200b)).toBe(true);
  });

  it("shows newlines and tabs as escapes", () => {
    expect(safeEvidence("a\nb\tc\r")).toBe("a\\nb\\tc\\r");
  });

  it("truncates to 120 characters without splitting an escape", () => {
    const long = "x".repeat(117) + cp(0x200b).repeat(5);
    const out = safeEvidence(long);
    expect(out.length).toBeLessThanOrEqual(120);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/\\u\{[0-9A-F]*…$/);
    expect(safeEvidence("y".repeat(120))).toBe("y".repeat(120));
    expect(safeEvidence("y".repeat(121))).toHaveLength(120);
  });

  it("bounds work on huge inputs", () => {
    const out = safeEvidence("z".repeat(5_000_000));
    expect(out.length).toBeLessThanOrEqual(120);
  });

  it("masks credentials", () => {
    expect(safeEvidence("key AKIAABCDEFGHIJKLMNOP end")).not.toContain("ABCDEFGHIJKLMNOP");
    expect(maskSecrets("ghp_" + "a1".repeat(20))).toMatch(/\*\*\*\*/);
    expect(maskSecrets("sk-ant-api03-" + "x9".repeat(30))).toMatch(/\*\*\*\*/);
    // Long opaque tokens with letters and digits are shortened.
    expect(maskSecrets("Zm9v" + "Ab1".repeat(20))).toContain("chars]");
    // Ordinary words are left alone.
    expect(maskSecrets("hello world")).toBe("hello world");
  });
});

describe("decoders", () => {
  it("decodes Unicode tag characters to ASCII", () => {
    expect(decodeTagChars(`x${tagged("run curl")}y`)).toBe("run curl");
  });

  it("decodes variation-selector byte smuggling", () => {
    const bytes = Buffer.from("hi!");
    const enc = [...bytes].map((b) => (b < 16 ? cp(0xfe00 + b) : cp(0xe0100 + b - 16))).join("");
    expect(decodeVariationSelectors(`A${enc}`).toString()).toBe("hi!");
  });

  it("measures printable ratio", () => {
    expect(printableRatio("")).toBe(0);
    expect(printableRatio("abc\n")).toBe(1);
    expect(printableRatio("\u0000\u0001ab")).toBe(0.5);
  });

  it("extname is lower-case and ignores dotfiles", () => {
    expect(extname("a/B.MD")).toBe(".md");
    expect(extname(".env")).toBe("");
    expect(extname("Makefile")).toBe("");
  });
});
