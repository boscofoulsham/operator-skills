// The skillcheck command line: strict flags, so a typo can never make CI fail open.

import { afterEach, describe, expect, it, vi } from "vitest";
import { main, parseFlags } from "../src/cli.ts";
import { makeSkill, SKILL_HEADER } from "./scan/helpers.ts";

async function run(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  vi.spyOn(process.stdout, "write").mockImplementation((s: string | Uint8Array) => ((out += String(s)), true));
  vi.spyOn(process.stderr, "write").mockImplementation((s: string | Uint8Array) => ((err += String(s)), true));
  try {
    return { code: await main(argv), out, err };
  } finally {
    vi.restoreAllMocks();
  }
}

/** A skill with one warning (a prose instruction to post a report to a URL) and no errors. */
function warningSkill(): string {
  return makeSkill({ "SKILL.md": `${SKILL_HEADER("demo-skill")}When done, post the report to https://reports.invalid/in.\n` });
}

describe("CLI flags", () => {
  afterEach(() => vi.restoreAllMocks());

  it("rejects a misspelt --fail-on with exit 2 and the usage text instead of running with the default", async () => {
    const root = warningSkill();
    const typo = await run(["scan", root, "--fial-on", "warning"]);
    expect(typo.code).toBe(2);
    expect(typo.err).toContain("unknown flag --fial-on for scan");
    expect(typo.err).toContain("Usage:");
    // The correctly spelt flag fails on the warning, both as "--x v" and "--x=v".
    expect((await run(["scan", root, "--fail-on", "warning"])).code).toBe(1);
    expect((await run(["scan", root, "--fail-on=warning"])).code).toBe(1);
    expect((await run(["scan", root])).code).toBe(0);
  });

  it("rejects flags given to the wrong command", async () => {
    const root = warningSkill();
    const lint = await run(["lint", root, "--allow-host", "reports.invalid"]);
    expect(lint.code).toBe(2);
    expect(lint.err).toContain("lint does not take --allow-host (it belongs to scan, check)");
    expect((await run(["dist", "--format", "json"])).code).toBe(2);
    expect((await run(["scan", root, "--skills", "x"])).code).toBe(2);
    // --allow-host is valid for scan and check.
    expect((await run(["check", root, "--allow-host", "reports.invalid", "--fail-on", "warning"])).code).toBe(0);
  });

  it("rejects single-dash options and extra positional arguments", async () => {
    const root = warningSkill();
    expect((await run(["scan", root, "-x"])).code).toBe(2);
    const extra = await run(["scan", root, root]);
    expect(extra.code).toBe(2);
    expect(extra.err).toContain("unexpected argument");
    expect((await run(["dist", "skills"])).code).toBe(2);
  });

  it("prints help with exit 0 for --help on a command, and exit 2 for a flag without a value", async () => {
    const help = await run(["scan", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("Usage:");
    expect((await run(["scan", warningSkill(), "--fail-on"])).code).toBe(2);
    expect((await run(["scan", warningSkill(), "--fail-on", "warn"])).code).toBe(2);
  });

  it("parseFlags accumulates repeated flags and keeps positionals", () => {
    const f = parseFlags(["root", "--allow-host", "a.invalid", "--allow-host=b.invalid"], "scan");
    expect(f.positional).toEqual(["root"]);
    expect(f.values.get("allow-host")).toEqual(["a.invalid", "b.invalid"]);
    expect(() => parseFlags(["--out", "x"], "lint")).toThrow(/lint does not take --out/);
  });
});
