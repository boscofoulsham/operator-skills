import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCatalogue, catalogueSha256, filterSplit, loadCatalogueEntries, parseCases, parseSplit } from "../../src/evals/trigger/cases.ts";
import { buildRunFile, opaqueId, prepareTrigger, readTriggerRunFile, validatePicks, writeJson } from "../../src/evals/trigger/ops.ts";
import { CASES, casesYaml, tmp, writeSkills } from "./helpers.ts";

const names = ["alpha-skill", "beta-skill"];

describe("cases", () => {
  it("parses, filters by split and rejects bad files", () => {
    const cases = parseCases(casesYaml(), "cases.yml", names);
    expect(cases).toHaveLength(4);
    expect(filterSplit(cases, "dev").map((c) => c.id)).toEqual(["a-pos-1", "b-pos-1"]);
    expect(filterSplit(cases, "all")).toHaveLength(4);
    expect(() => parseCases(casesYaml([...CASES, CASES[0]!]), "c.yml")).toThrow(/duplicate case id "a-pos-1"/);
    expect(() => parseCases(casesYaml(), "c.yml", ["beta-skill"])).toThrow(/unknown skill "alpha-skill"/);
    expect(() => parseCases("version: 2\ncases: []", "c.yml")).toThrow(/c\.yml/);
    expect(() => parseCases(": : :\n  - [", "c.yml")).toThrow(/not valid YAML/);
    expect(() => parseSplit("middle")).toThrow(/--split/);
  });
  it("parses the real 100-case file when present", () => {
    const p = join(import.meta.dirname, "..", "..", "evals", "trigger", "cases.yml");
    if (!existsSync(p)) return;
    expect(parseCases(readFileSync(p, "utf8"), p).length).toBeGreaterThanOrEqual(100);
  });
});

describe("catalogue", () => {
  it("reads name and description, shuffles by seed and hashes the exact text", () => {
    const entries = loadCatalogueEntries(writeSkills(tmp()));
    expect(entries.map((e) => e.name)).toEqual(names);
    const a = buildCatalogue(entries, 7);
    expect(a).toBe(buildCatalogue(entries, 7));
    expect(a).toContain("## alpha-skill\nDrafts alpha reports");
    expect(catalogueSha256(a)).toMatch(/^[0-9a-f]{64}$/);
    const orders = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => buildCatalogue(entries, s)));
    expect(orders.size).toBe(2);
  });
  it("fails on a missing description", () => {
    const root = tmp();
    writeSkills(root);
    writeFileSync(join(root, "skills", "alpha-skill", "SKILL.md"), "---\nname: alpha-skill\n---\nbody\n");
    expect(() => loadCatalogueEntries(join(root, "skills"))).toThrow(/no description/);
  });
});

describe("prepareTrigger", () => {
  const setup = (seed = 7, batchSize = 3) => {
    const root = tmp();
    const entries = loadCatalogueEntries(writeSkills(root));
    const outDir = join(root, "work");
    const manifest = prepareTrigger({ entries, cases: CASES, outDir, seed, batchSize });
    return { root, outDir, manifest, entries };
  };

  it("writes catalogue, instructions, batches and manifest", () => {
    const { outDir, manifest } = setup();
    expect(readdirSync(outDir).sort()).toEqual(["batches", "catalogue.md", "manifest.json", "router-instructions.md"]);
    expect(readdirSync(join(outDir, "batches"))).toEqual(["batch-01.jsonl", "batch-02.jsonl"]);
    expect(manifest.batches.map((b) => b.ids.length)).toEqual([3, 1]);
    expect(readFileSync(join(outDir, "router-instructions.md"), "utf8")).toContain("answer with the single skill that should be used, or none");
  });

  it("leaks no expected label, case id or skill-per-case information into the work folder", () => {
    const { outDir } = setup();
    const batchText = readdirSync(join(outDir, "batches")).map((f) => readFileSync(join(outDir, "batches", f), "utf8")).join("\n");
    for (const line of batchText.split("\n").filter(Boolean)) expect(Object.keys(JSON.parse(line)).sort()).toEqual(["id", "prompt"]);
    const manifestText = readFileSync(join(outDir, "manifest.json"), "utf8");
    for (const c of CASES) {
      expect(batchText).not.toContain(`"${c.id}"`);
      expect(manifestText).not.toContain(c.id);
    }
    expect(manifestText).not.toMatch(/expected|positive|negative/);
  });

  it("is deterministic for a seed and changes order for another", () => {
    const a = setup(7);
    const b = setup(7);
    const c = setup(8);
    expect(b.manifest).toEqual(a.manifest);
    expect(readFileSync(join(b.outDir, "catalogue.md"), "utf8")).toBe(readFileSync(join(a.outDir, "catalogue.md"), "utf8"));
    expect(c.manifest.batches.flatMap((x) => x.ids)).not.toEqual(a.manifest.batches.flatMap((x) => x.ids));
  });

  it("rejects a bad batch size", () => {
    const { entries } = setup();
    expect(() => prepareTrigger({ entries, cases: CASES, outDir: tmp(), seed: 1, batchSize: 0 })).toThrow(/--batch/);
  });
});

describe("validatePicks", () => {
  const lines = (picks: Array<[string, string | null]>) => picks.map(([id, pick]) => JSON.stringify({ id: opaqueId(id, 7), pick })).join("\n");
  const good: Array<[string, string | null]> = [["a-pos-1", "alpha-skill"], ["a-neg-1", null], ["b-pos-1", "beta-skill"], ["b-neg-1", "alpha-skill"]];

  it("maps opaque ids back to case ids in case order, and accepts real ids too", () => {
    expect(validatePicks(lines(good), "p", CASES, names, 7).map((p) => p.id)).toEqual(CASES.map((c) => c.id));
    const real = good.map(([id, pick]) => JSON.stringify({ id, pick })).join("\n");
    expect(validatePicks(real, "p", CASES, names, 7)).toHaveLength(4);
  });
  it("rejects an unknown skill, a missing case, a duplicate, an unknown id and bad shapes", () => {
    expect(() => validatePicks(lines([...good.slice(0, 3), ["b-neg-1", "gamma"]]), "p", CASES, names, 7)).toThrow(/"gamma" is not a known skill/);
    expect(() => validatePicks(lines(good.slice(0, 3)), "p", CASES, names, 7)).toThrow(/1 case\(s\) have no pick/);
    expect(() => validatePicks(lines([...good, good[0]!]), "p", CASES, names, 7)).toThrow(/duplicate pick/);
    expect(() => validatePicks(`${lines(good)}\n{"id":"zzz","pick":null}`, "p", CASES, names, 7)).toThrow(/unknown id "zzz"/);
    expect(() => validatePicks('{"id":"a-pos-1","pick":"x","extra":1}', "p", CASES, names, 7)).toThrow(/p:1/);
    expect(() => validatePicks("not json", "p", CASES, names, 7)).toThrow(/not valid JSON/);
  });
});

describe("run files", () => {
  it("round trips and warns when descriptions changed since the picks", () => {
    const picks = CASES.map((c) => ({ id: c.id, pick: c.expected }));
    const meta = { date: "2026-12-09", model: "m", method: "claude-code-subagent", seed: 7 };
    const same = buildRunFile({ meta, seenSha256: "a".repeat(64), currentSha256: "a".repeat(64), picks });
    expect(same.warnings).toEqual([]);
    const changed = buildRunFile({ meta, seenSha256: "a".repeat(64), currentSha256: "b".repeat(64), picks });
    expect(changed.warnings[0]).toMatch(/WARNING: the skill descriptions have changed/);
    const path = join(tmp(), "runs", "t.json");
    writeJson(path, { ...same.run, meta: { ...meta, usage: { calls: 4, inputTokens: 9, outputTokens: 3 } } });
    const back = readTriggerRunFile(path);
    expect(back.picks).toEqual(picks);
    expect(back.meta.usage?.calls).toBe(4);
  });
  it("rejects files that are not trigger run files", () => {
    const p = join(tmp(), "x.json");
    writeFileSync(p, '{"meta":{}}');
    expect(() => readTriggerRunFile(p)).toThrow(/not a trigger run file/);
    expect(() => readTriggerRunFile(join(tmp(), "missing.json"))).toThrow(/cannot read run file/);
  });
});
