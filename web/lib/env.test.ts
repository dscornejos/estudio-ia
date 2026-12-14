import { describe, expect, it } from "vitest";
import { checkAuthEnv, checkServerEnv } from "./env";

describe("checkServerEnv", () => {
  it("acepta una configuración completa", () => {
    const r = checkServerEnv({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pk",
      ANTHROPIC_API_KEY: "k",
      SITE_URL: "http://localhost:3000",
      LOGIN_THROTTLE_SECRET: "x".repeat(32),
      SUPABASE_SECRET_KEY: "sk",
    });
    expect(r.ok).toBe(true);
  });

  it("lista solo los nombres que faltan, sin valores", () => {
    const r = checkServerEnv({ ANTHROPIC_API_KEY: "secreto" });
    expect(r).toEqual({
      ok: false,
      missing: [
        "LOGIN_THROTTLE_SECRET",
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
        "NEXT_PUBLIC_SUPABASE_URL",
        "SITE_URL",
        "SUPABASE_SECRET_KEY",
      ],
    });
    expect(JSON.stringify(r)).not.toContain("secreto");
  });

  it("rechaza una URL inválida", () => {
    const r = checkServerEnv({
      NEXT_PUBLIC_SUPABASE_URL: "no-es-url",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pk",
      ANTHROPIC_API_KEY: "k",
      SITE_URL: "http://localhost:3000",
      LOGIN_THROTTLE_SECRET: "x".repeat(32),
      SUPABASE_SECRET_KEY: "sk",
    });
    expect(r).toEqual({ ok: false, missing: ["NEXT_PUBLIC_SUPABASE_URL"] });
  });
});

describe("checkServerEnv con proveedor LLM", () => {
  const base = {
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pk",
    SITE_URL: "http://localhost:3000",
    LOGIN_THROTTLE_SECRET: "x".repeat(32),
    SUPABASE_SECRET_KEY: "sk",
  };
  it("con Gemini exige GEMINI_API_KEY y no la de Claude", () => {
    expect(checkServerEnv({ ...base, LLM_PROVIDER: "gemini", GEMINI_API_KEY: "g" }).ok).toBe(true);
    expect(checkServerEnv({ ...base, LLM_PROVIDER: "gemini", ANTHROPIC_API_KEY: "k" })).toEqual({ ok: false, missing: ["GEMINI_API_KEY"] });
  });
  it("sin proveedor exige ANTHROPIC_API_KEY", () => {
    expect(checkServerEnv(base)).toEqual({ ok: false, missing: ["ANTHROPIC_API_KEY"] });
  });
});

describe("checkAuthEnv", () => {
  it("las cuentas funcionan sin ANTHROPIC_API_KEY", () => {
    const r = checkAuthEnv({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pk",
      SITE_URL: "http://127.0.0.1:3000",
      LOGIN_THROTTLE_SECRET: "x".repeat(32),
    });
    expect(r.ok).toBe(true);
  });
});
