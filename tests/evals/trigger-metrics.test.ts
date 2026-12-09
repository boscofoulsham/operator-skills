import { describe, expect, it } from "vitest";
import { belowMinF1, computeTriggerReport, formatTriggerReport, skillsFromCases } from "../../src/evals/trigger/metrics.ts";
import type { TriggerCase } from "../../src/types.ts";

const mk = (id: string, expected: string | null): TriggerCase => ({ id, for: expected ?? "a", kind: expected ? "positive" : "negative", split: "dev", prompt: id, expected });

describe("computeTriggerReport", () => {
  // Hand computed. Skills a and b, six cases:
  // c1 exp a pick a | c2 exp a pick b | c3 exp b pick b | c4 exp none pick a | c5 exp none pick none | c6 exp b pick none
  // a: tp 1 (c1), fp 1 (c4), fn 1 (c2) -> P 0.5 R 0.5 F1 0.5. b: tp 1 (c3), fp 1 (c2), fn 1 (c6) -> same.
  const cases = [mk("c1", "a"), mk("c2", "a"), mk("c3", "b"), mk("c4", null), mk("c5", null), mk("c6", "b")];
  const picks = [
    { id: "c1", pick: "a" }, { id: "c2", pick: "b" }, { id: "c3", pick: "b" },
    { id: "c4", pick: "a" }, { id: "c5", pick: null }, { id: "c6", pick: null },
  ];

  it("matches the hand computation, including expected-none cases in accuracy", () => {
    const r = computeTriggerReport(cases, picks, ["a", "b"]);
    expect(r.perSkill).toEqual([
      { skill: "a", tp: 1, fp: 1, fn: 1, precision: 0.5, recall: 0.5, f1: 0.5 },
      { skill: "b", tp: 1, fp: 1, fn: 1, precision: 0.5, recall: 0.5, f1: 0.5 },
    ]);
    expect(r.macroF1).toBe(0.5);
    expect(r.accuracy).toBe(0.5); // c1, c3, c5 correct out of 6
    expect(r.n).toBe(6);
  });

  it("builds the confusion matrix with rows expected and columns picked, none included", () => {
    const r = computeTriggerReport(cases, picks, ["a", "b"]);
    expect(r.confusion).toEqual({
      a: { a: 1, b: 1, none: 0 },
      b: { a: 0, b: 1, none: 1 },
      none: { a: 1, b: 0, none: 1 },
    });
    const md = formatTriggerReport(r);
    expect(md).toContain("| expected \\ picked | a | b | none |");
    expect(md).toContain("| none | 1 | 0 | 1 |");
  });

  it("uses 0 for precision, recall and F1 when a denominator is zero", () => {
    // Skill c is never expected and never picked: tp, fp, fn all 0.
    const r = computeTriggerReport(cases, picks, ["a", "b", "c"]);
    expect(r.perSkill[2]).toEqual({ skill: "c", tp: 0, fp: 0, fn: 0, precision: 0, recall: 0, f1: 0 });
    expect(r.macroF1).toBeCloseTo(1 / 3, 10);
  });

  it("handles all-none picks: every F1 is 0 and accuracy is the share of expected-none cases", () => {
    const r = computeTriggerReport(cases, cases.map((c) => ({ id: c.id, pick: null })), ["a", "b"]);
    expect(r.perSkill.every((s) => s.f1 === 0 && s.precision === 0 && s.tp === 0)).toBe(true);
    expect(r.perSkill[0]?.fn).toBe(2);
    expect(r.accuracy).toBeCloseTo(2 / 6, 10);
  });

  it("gives F1 1 for a perfect run", () => {
    const r = computeTriggerReport(cases, cases.map((c) => ({ id: c.id, pick: c.expected })), ["a", "b"]);
    expect(r.macroF1).toBe(1);
    expect(r.accuracy).toBe(1);
  });

  it("rejects a pick for a skill that does not exist", () => {
    expect(() => computeTriggerReport(cases, [...picks.slice(0, 5), { id: "c6", pick: "zzz" }], ["a", "b"])).toThrow(/"zzz" is not a known skill/);
  });

  it("rejects missing, duplicate and unknown ids", () => {
    expect(() => computeTriggerReport(cases, picks.slice(0, 5), ["a", "b"])).toThrow(/no pick for case "c6"/);
    expect(() => computeTriggerReport(cases, [...picks, { id: "c1", pick: "a" }], ["a", "b"])).toThrow(/duplicate pick for case "c1"/);
    expect(() => computeTriggerReport(cases, [...picks, { id: "nope", pick: null }], ["a", "b"])).toThrow(/unknown case "nope"/);
  });

  it("handles an empty case list without dividing by zero", () => {
    const r = computeTriggerReport([], [], ["a"]);
    expect(r.accuracy).toBe(0);
    expect(r.macroF1).toBe(0);
  });
});

describe("helpers", () => {
  it("lists skills from cases and finds those under the F1 floor", () => {
    expect(skillsFromCases([mk("x", "b"), mk("y", null), mk("z", "a")])).toEqual(["a", "b"]);
    const r = computeTriggerReport([mk("c1", "a")], [{ id: "c1", pick: null }], ["a"]);
    expect(belowMinF1(r, 0.8).map((s) => s.skill)).toEqual(["a"]);
    expect(belowMinF1(r, 0)).toEqual([]);
  });
});
