import { describe, expect, it } from "vitest";
import { meanPassAt1, passPowerK, wilsonInterval } from "../../src/evals/outcome/stats.ts";
import { makeRng, parseJsonLines, seededShuffle } from "../../src/evals/util.ts";
import { z } from "zod";

describe("wilsonInterval", () => {
  // Reference values from the standard Wilson score formula at 95% (z = 1.96), to 4 decimal places.
  it.each([
    [8, 10, 0.4902, 0.9433],
    [5, 10, 0.2366, 0.7634],
    [0, 10, 0, 0.2775],
    [10, 10, 0.7225, 1],
    [1, 2, 0.0945, 0.9055],
  ])("%i of %i", (k, n, lo, hi) => {
    const [l, h] = wilsonInterval(k, n) as [number, number];
    expect(l).toBeCloseTo(lo, 3);
    expect(h).toBeCloseTo(hi, 3);
  });
  it("returns null for n = 0 and throws for impossible counts", () => {
    expect(wilsonInterval(0, 0)).toBeNull();
    expect(() => wilsonInterval(3, 2)).toThrow(RangeError);
    expect(() => wilsonInterval(-1, 2)).toThrow(RangeError);
  });
  it("stays inside [0, 1] and narrows as n grows", () => {
    const [l1, h1] = wilsonInterval(7, 10) as [number, number];
    const [l2, h2] = wilsonInterval(70, 100) as [number, number];
    expect(h2 - l2).toBeLessThan(h1 - l1);
    expect(l1).toBeGreaterThanOrEqual(0);
    expect(h1).toBeLessThanOrEqual(1);
  });
});

describe("pass^k and pass@1", () => {
  it("counts only tasks that pass every run", () => {
    const runs = [[true, true, true], [true, false, true], [false, false, false], [true, true, true]];
    expect(passPowerK(runs)).toBe(0.5);
    expect(meanPassAt1(runs)).toBeCloseTo(8 / 12, 10);
  });
  it("is null with no tasks and never counts an empty run list as a pass", () => {
    expect(passPowerK([])).toBeNull();
    expect(meanPassAt1([])).toBeNull();
    expect(passPowerK([[]])).toBe(0);
  });
});

describe("seeded shuffle", () => {
  const items = Array.from({ length: 20 }, (_, i) => i);
  it("is deterministic for a seed and a permutation of the input", () => {
    expect(seededShuffle(items, 7)).toEqual(seededShuffle(items, 7));
    expect([...seededShuffle(items, 7)].sort((a, b) => a - b)).toEqual(items);
  });
  it("differs across seeds and does not mutate the input", () => {
    expect(seededShuffle(items, 7)).not.toEqual(seededShuffle(items, 8));
    expect(items[0]).toBe(0);
    expect(items).toHaveLength(20);
  });
  it("makeRng stays in [0, 1) and repeats for a seed", () => {
    const a = makeRng(1);
    const b = makeRng(1);
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
  it("is pinned to known output so a platform or algorithm change is noticed", () => {
    expect(seededShuffle([1, 2, 3, 4, 5], 7)).toMatchInlineSnapshot(`
      [
        4,
        2,
        3,
        5,
        1,
      ]
    `);
  });
});

describe("parseJsonLines", () => {
  const schema = z.strictObject({ a: z.number() });
  it("skips blank lines and reports the line of a bad record", () => {
    expect(parseJsonLines('{"a":1}\n\n{"a":2}\n', schema, "f")).toEqual([{ a: 1 }, { a: 2 }]);
    expect(() => parseJsonLines('{"a":1}\n{bad', schema, "f")).toThrow(/f:2: not valid JSON/);
    expect(() => parseJsonLines('{"a":"x"}', schema, "f")).toThrow(/f:1: a/);
    expect(() => parseJsonLines('{"a":1,"b":2}', schema, "f")).toThrow(/f:1/);
  });
});
