import { describe, expect, it, vi } from "vitest";
import { JobPaused, resumable, type ResponseStore } from "./resumable";
import type { JsonRequest, LlmClient } from "./types";

const req = (user: string): JsonRequest => ({ purpose: "generate", role: "generation", system: "s", user, schema: {}, effort: "low" });
const usage = { purpose: "generate" as const, model: "m", input_tokens: 1, output_tokens: 1 };

function memory(): ResponseStore & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>();
  return { map, get: async (k) => map.get(k), put: async (k, d) => void map.set(k, d) };
}

describe("resumable", () => {
  it("test_second_slice_reuses_saved_responses", async () => {
    const store = memory();
    const llm: LlmClient = { completeJson: vi.fn(async (r) => ({ data: { u: r.user }, usage })) };
    let now = 0;
    const first = resumable(llm, store, { startBefore: 100, stopAt: 60_000 }, () => now);
    expect((await first.completeJson(req("a"))).data).toEqual({ u: "a" });
    now = 100;
    await expect(first.completeJson(req("b"))).rejects.toBeInstanceOf(JobPaused);
    expect(first.saved).toBe(1);

    const second = resumable(llm, store, { startBefore: 300, stopAt: 60_000 }, () => now);
    const again = await second.completeJson(req("a"));
    expect(again).toMatchObject({ data: { u: "a" }, usage: { input_tokens: 0, output_tokens: 0 } });
    await second.completeJson(req("b"));
    expect(llm.completeJson).toHaveBeenCalledTimes(2);
  });

  it("test_stops_waiting_at_the_limit", async () => {
    const llm: LlmClient = { completeJson: () => new Promise(() => undefined) };
    const t0 = Date.now();
    const r = resumable(llm, memory(), { startBefore: t0 + 1000, stopAt: t0 + 30 });
    await expect(r.completeJson(req("a"))).rejects.toBeInstanceOf(JobPaused);
    expect(r.saved).toBe(0);
  });

  it("test_settle_waits_for_calls_in_flight", async () => {
    const store = memory();
    const llm: LlmClient = { completeJson: () => new Promise((ok) => setTimeout(() => ok({ data: 1, usage }), 20)) };
    const t0 = Date.now();
    const r = resumable(llm, store, { startBefore: t0 + 1000, stopAt: t0 + 5000 });
    void r.completeJson(req("a"));
    await r.settle();
    expect(store.map.size).toBe(1);
  });
});

describe("resumable con respuestas por partes", () => {
  it("test_text_after_the_cut_is_ignored", async () => {
    let send: ((t: string) => void) | undefined;
    const llm: LlmClient = {
      completeJson: (r) => {
        send = r.onText;
        return new Promise(() => undefined);
      },
    };
    const onText = vi.fn();
    const t0 = Date.now();
    const r = resumable(llm, memory(), { startBefore: t0 + 1000, stopAt: t0 + 300 });
    const p = r.completeJson({ ...req("a"), onText });
    await vi.waitFor(() => expect(send).toBeDefined());
    send?.("antes");
    await expect(p).rejects.toBeInstanceOf(JobPaused);
    send?.("después");
    expect(onText.mock.calls).toEqual([["antes"]]);
  });
});
