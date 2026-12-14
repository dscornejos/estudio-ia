import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL, modelRoles } from "./models";

describe("modelRoles", () => {
  it("usa el modelo por defecto si no hay configuración", () => {
    expect(modelRoles({})).toEqual({ generation: DEFAULT_MODEL, planning: DEFAULT_MODEL });
  });
  it("respeta los modelos configurados", () => {
    expect(modelRoles({ LLM_GENERATION_MODEL: "claude-haiku-5-5" }).generation).toBe("claude-haiku-5-5");
  });
});
