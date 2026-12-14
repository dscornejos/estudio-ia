import { describe, expect, it } from "vitest";
import { FakeLlm } from "./fake";
import { DEFAULT_MONTHLY_TOKEN_CAP, metered, MemoryUsageSink, monthlyTokenCap } from "./metered";
import { LlmError } from "./types";

const req = { purpose: "classify" as const, role: "planning" as const, system: "s", user: "u", schema: {}, effort: "low" as const };

describe("metered", () => {
  it("bloquea antes de llamar si se superó el tope (429)", async () => {
    const fake = new FakeLlm(() => ({}));
    const err = await metered(fake, new MemoryUsageSink(100), 100).completeJson(req).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.httpStatus).toBe(429);
    expect(fake.calls).toHaveLength(0);
  });

  it("tope 0 = sin tope", async () => {
    const sink = new MemoryUsageSink(10 ** 9);
    await metered(new FakeLlm(() => ({})), sink, 0).completeJson(req);
    expect(sink.entries).toHaveLength(1);
  });
});

describe("monthlyTokenCap", () => {
  it("lee LLM_MONTHLY_TOKEN_CAP y cae al default si es inválido", () => {
    expect(monthlyTokenCap({})).toBe(DEFAULT_MONTHLY_TOKEN_CAP);
    expect(monthlyTokenCap({ LLM_MONTHLY_TOKEN_CAP: "500" })).toBe(500);
    expect(monthlyTokenCap({ LLM_MONTHLY_TOKEN_CAP: "-3" })).toBe(DEFAULT_MONTHLY_TOKEN_CAP);
  });
});
