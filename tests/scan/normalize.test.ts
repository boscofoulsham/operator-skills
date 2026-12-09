import { describe, expect, it } from "vitest";
import { foldView, sourceSpan, stripInvisible } from "../../src/scan/normalize.ts";

const cp = (...c: number[]): string => String.fromCodePoint(...c);

function fold(s: string): string {
  return foldView(stripInvisible(s)).text;
}

describe("stripInvisible", () => {
  it("is the identity when there is nothing to strip", () => {
    const v = stripInvisible("plain text");
    expect(v.text).toBe("plain text");
    expect(v.droppedInvisible).toBe(false);
    expect(Array.from(v.map)).toEqual([...Array(11).keys()]);
  });

  it("drops zero-width, bidi, tag and variation characters and maps back to the source", () => {
    const src = `cu${cp(0x200b)}rl ${cp(0x202e)}x${cp(0xe0041)}y${cp(0xfe0f)}`;
    const v = stripInvisible(src);
    expect(v.text).toBe("curl xy");
    expect(v.droppedInvisible).toBe(true);
    // "r" is at source offset 3 (after the zero-width space).
    expect(v.map[2]).toBe(3);
    expect(sourceSpan(v, 0, 4)).toEqual({ start: 0, end: 5 });
  });

  it("keeps a byte-order mark at the very start", () => {
    expect(stripInvisible(`${cp(0xfeff)}a`).text).toBe(`${cp(0xfeff)}a`);
    expect(stripInvisible(`a${cp(0xfeff)}b`).text).toBe("ab");
  });
});

describe("foldView", () => {
  it("lower-cases and collapses whitespace, keeping paragraph breaks", () => {
    expect(fold("IGNORE   all\n\tPREVIOUS")).toBe("ignore all previous");
    expect(fold("a\n\nb")).toBe("a\nb");
  });

  it("joins letter-spaced words", () => {
    expect(fold("i g n o r e  a l l  p r e v i o u s")).toBe("ignore all previous");
    expect(fold("i g n o r e a l l")).toBe("ignoreall");
    // two-letter runs join only next to a joined run
    expect(fold("t o  i g n o r e")).toBe("to ignore");
    expect(fold("I am a b")).toBe("i am a b");
  });

  it("folds full-width letters and look-alike Cyrillic and Greek letters", () => {
    expect(fold("ｉｇｎｏｒｅ")).toBe("ignore");
    // Cyrillic i, o and Greek omicron
    expect(fold(`${cp(0x456)}gn${cp(0x43e)}re pr${cp(0x3bf)}vious`)).toBe("ignore provious");
  });

  it("maps every folded character back into the source", () => {
    const src = "X  i g n o r e\n\nY";
    const v = foldView(stripInvisible(src));
    for (let i = 0; i < v.text.length; i++) {
      const s = v.map[i] ?? -1;
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThan(src.length);
    }
    const at = v.text.indexOf("ignore");
    expect(src[v.map[at] ?? 0]).toBe("i");
    expect(src[v.map[at + 5] ?? 0]).toBe("e");
  });

  it("strips zero-width characters before folding", () => {
    expect(fold(`ig${cp(0x200b)}nore`)).toBe("ignore");
  });

  it("is fast on 1 MB of single letters and spaces", () => {
    const s = "a ".repeat(512 * 1024);
    const t = performance.now();
    fold(s);
    expect(performance.now() - t).toBeLessThan(1000);
  });
});
