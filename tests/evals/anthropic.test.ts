import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { API_URL, ApiError, CallCapError, type FetchLike, apiKeyFromEnv, createAnthropicClient, mapConcurrent, parseModelJson } from "../../src/evals/anthropic.ts";
import { runTriggerApi } from "../../src/evals/trigger/ops.ts";
import { CASES } from "./helpers.ts";

const reply = (text: string, status = 200, usage = { input_tokens: 10, output_tokens: 2 }) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (status === 200 ? JSON.stringify({ content: [{ type: "text", text }], usage }) : text),
});
const noSleep = async () => {};

describe("createAnthropicClient", () => {
  it("sends the documented request and returns the text, summing usage", async () => {
    const f = vi.fn<FetchLike>(async () => reply('{"skill":null}'));
    const c = createAnthropicClient({ apiKey: "k-test", fetch: f });
    expect(await c.complete({ model: "m", system: "S", user: "U" })).toBe('{"skill":null}');
    const [url, init] = f.mock.calls[0] as Parameters<FetchLike>;
    expect(url).toBe(API_URL);
    expect(init.headers["x-api-key"]).toBe("k-test");
    expect(init.headers["anthropic-version"]).toBe("2023-06-01");
    const body = JSON.parse(init.body);
    expect(body).not.toHaveProperty("temperature");
    expect(body).toMatchObject({ model: "m", system: "S", messages: [{ role: "user", content: "U" }] });
    await c.complete({ model: "m", user: "U2" });
    expect(c.usage()).toEqual({ calls: 2, inputTokens: 20, outputTokens: 4 });
  });

  it("retries 429 and 5xx then succeeds, at most 4 tries", async () => {
    const f = vi.fn<FetchLike>().mockResolvedValueOnce(reply("slow down", 429)).mockResolvedValueOnce(reply("oops", 503)).mockResolvedValueOnce(reply("ok"));
    const c = createAnthropicClient({ apiKey: "k", fetch: f, sleep: noSleep });
    expect(await c.complete({ model: "m", user: "u" })).toBe("ok");
    const always = vi.fn<FetchLike>(async () => reply("down", 500));
    await expect(createAnthropicClient({ apiKey: "k", fetch: always, sleep: noSleep }).complete({ model: "m", user: "u" })).rejects.toThrow(/HTTP 500/);
    expect(always).toHaveBeenCalledTimes(4);
  });

  it("does not retry a 400 and reports the status", async () => {
    const f = vi.fn<FetchLike>(async () => reply("bad model", 400));
    const err = await createAnthropicClient({ apiKey: "k", fetch: f, sleep: noSleep }).complete({ model: "m", user: "u" }).catch((e: ApiError) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(400);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("surfaces network errors and malformed bodies", async () => {
    const net = createAnthropicClient({ apiKey: "k", retries: 0, fetch: async () => { throw new Error("boom"); } });
    await expect(net.complete({ model: "m", user: "u" })).rejects.toThrow(/network error: boom/);
    const bad = createAnthropicClient({ apiKey: "k", fetch: async () => ({ ok: true, status: 200, text: async () => "<html>" }) });
    await expect(bad.complete({ model: "m", user: "u" })).rejects.toThrow(/not JSON/);
    const noContent = createAnthropicClient({ apiKey: "k", fetch: async () => ({ ok: true, status: 200, text: async () => "{}" }) });
    await expect(noContent.complete({ model: "m", user: "u" })).rejects.toThrow(/no content/);
  });

  it("stops at the call cap before spending more", async () => {
    const f = vi.fn<FetchLike>(async () => reply("x"));
    const c = createAnthropicClient({ apiKey: "k", fetch: f, maxCalls: 2 });
    await c.complete({ model: "m", user: "1" });
    await c.complete({ model: "m", user: "2" });
    await expect(c.complete({ model: "m", user: "3" })).rejects.toBeInstanceOf(CallCapError);
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe("apiKeyFromEnv", () => {
  it("is null when the key is missing or blank (the CLI then reports skipped)", () => {
    expect(apiKeyFromEnv({})).toBeNull();
    expect(apiKeyFromEnv({ ANTHROPIC_API_KEY: "  " })).toBeNull();
    expect(apiKeyFromEnv({ ANTHROPIC_API_KEY: "abc" })).toBe("abc");
  });
});

describe("parseModelJson", () => {
  const s = z.strictObject({ skill: z.string().nullable() });
  it("accepts bare or fenced JSON only", () => {
    expect(parseModelJson('{"skill":"a"}', s)).toEqual({ skill: "a" });
    expect(parseModelJson('```json\n{"skill":null}\n```', s)).toEqual({ skill: null });
  });
  it("rejects prose, extra keys and wrong types", () => {
    expect(() => parseModelJson('Sure! {"skill":"a"}', s)).toThrow(/not valid JSON/);
    expect(() => parseModelJson('{"skill":"a","why":"x"}', s)).toThrow(/failed validation/);
    expect(() => parseModelJson('{"skill":3}', s)).toThrow(/failed validation/);
  });
});

describe("mapConcurrent", () => {
  it("preserves order and respects the limit", async () => {
    let live = 0;
    let peak = 0;
    const out = await mapConcurrent([1, 2, 3, 4, 5, 6], 2, async (n) => {
      live++;
      peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 2));
      live--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12]);
    expect(peak).toBeLessThanOrEqual(2);
  });
});

describe("runTriggerApi", () => {
  const entries = [{ name: "alpha-skill", description: "d" }, { name: "beta-skill", description: "d" }];
  const client = (answer: (user: string) => string) => ({
    complete: async (r: { user: string }) => answer(r.user),
    usage: () => ({ calls: 0, inputTokens: 0, outputTokens: 0 }),
  });
  it("collects picks and puts the router instructions and catalogue in the system prompt", async () => {
    let system = "";
    const c = { usage: () => ({ calls: 0, inputTokens: 0, outputTokens: 0 }), complete: async (r: { system?: string; user: string }) => { system = r.system ?? ""; return r.user.includes("alpha") ? '{"skill":"alpha-skill"}' : '{"skill":null}'; } };
    const r = await runTriggerApi({ client: c, model: "m", entries, cases: CASES, seed: 7, concurrency: 2 });
    expect(r.picks.map((p) => p.pick)).toEqual(["alpha-skill", null, null, "alpha-skill"]);
    expect(system).toContain("Pick a skill only if the user is asking for the task it performs.");
    expect(system).toContain("## beta-skill");
  });
  it("fails the whole run on a malformed answer or a skill outside the set, naming the case", async () => {
    await expect(runTriggerApi({ client: client(() => "I think alpha"), model: "m", entries, cases: CASES, seed: 7, concurrency: 2 })).rejects.toThrow(/4 of 4 requests failed[\s\S]*a-pos-1/);
    await expect(runTriggerApi({ client: client(() => '{"skill":"made-up"}'), model: "m", entries, cases: CASES, seed: 7, concurrency: 1 })).rejects.toThrow(/"made-up" is not a known skill/);
  });
  it("propagates the call cap instead of recording it as a failed case", async () => {
    const capped = { usage: () => ({ calls: 0, inputTokens: 0, outputTokens: 0 }), complete: async () => { throw new CallCapError(1); } };
    await expect(runTriggerApi({ client: capped, model: "m", entries, cases: CASES, seed: 7, concurrency: 1 })).rejects.toBeInstanceOf(CallCapError);
  });
});
