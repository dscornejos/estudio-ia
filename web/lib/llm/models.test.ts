import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL, DEFAULT_MODELS, llmProvider, modelRoles } from "./models";

describe("modelRoles", () => {
  it("usa el modelo por defecto si no hay configuración", () => {
    expect(modelRoles({})).toEqual({ generation: DEFAULT_MODEL, planning: DEFAULT_MODEL });
  });
  it("respeta los modelos configurados", () => {
    expect(modelRoles({ LLM_GENERATION_MODEL: "claude-haiku-5-5" }).generation).toBe("claude-haiku-5-5");
  });
  it("con Gemini usa su modelo por defecto", () => {
    expect(modelRoles({ LLM_PROVIDER: "gemini" })).toEqual({ generation: DEFAULT_MODELS.gemini, planning: DEFAULT_MODELS.gemini });
  });
});

describe("llmProvider", () => {
  it("Claude por defecto y Gemini solo si se pide", () => {
    expect(llmProvider({})).toBe("anthropic");
    expect(llmProvider({ LLM_PROVIDER: " Gemini " })).toBe("gemini");
    expect(llmProvider({ LLM_PROVIDER: "otro" })).toBe("anthropic");
  });
});
