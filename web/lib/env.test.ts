import { describe, expect, it } from "vitest";
import { checkServerEnv } from "./env";

describe("checkServerEnv", () => {
  it("acepta una configuración completa", () => {
    const r = checkServerEnv({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pk",
      ANTHROPIC_API_KEY: "k",
    });
    expect(r.ok).toBe(true);
  });

  it("lista solo los nombres que faltan, sin valores", () => {
    const r = checkServerEnv({ ANTHROPIC_API_KEY: "secreto" });
    expect(r).toEqual({
      ok: false,
      missing: ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_URL"],
    });
    expect(JSON.stringify(r)).not.toContain("secreto");
  });

  it("rechaza una URL inválida", () => {
    const r = checkServerEnv({
      NEXT_PUBLIC_SUPABASE_URL: "no-es-url",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pk",
      ANTHROPIC_API_KEY: "k",
    });
    expect(r).toEqual({ ok: false, missing: ["NEXT_PUBLIC_SUPABASE_URL"] });
  });
});
