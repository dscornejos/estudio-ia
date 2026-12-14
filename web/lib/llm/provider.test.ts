import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { createLlm } = await import("./provider");
const { GeminiLlm } = await import("./gemini");
const { AnthropicLlm } = await import("./anthropic");

describe("createLlm", () => {
  it("elige el proveedor por LLM_PROVIDER y exige su clave", () => {
    expect(createLlm({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "g" })).toBeInstanceOf(GeminiLlm);
    expect(createLlm({ LLM_PROVIDER: "gemini", ANTHROPIC_API_KEY: "k" })).toBeNull();
    expect(createLlm({ ANTHROPIC_API_KEY: "k" })).toBeInstanceOf(AnthropicLlm);
    expect(createLlm({})).toBeNull();
  });
});
