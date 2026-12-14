import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("next/server", () => ({ connection: async () => {} }));

import { GET } from "./route";

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/health", () => {
  it("responde degraded y nombra lo que falta sin exponer valores", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "secreto");
    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.status).toBe("degraded");
    expect(body.missing_config).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(JSON.stringify(body)).not.toContain("secreto");
  });

  it("responde ok con la configuración completa", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pk");
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    vi.stubEnv("SITE_URL", "http://localhost:3000");
    vi.stubEnv("LOGIN_THROTTLE_SECRET", "x".repeat(32));
    vi.stubEnv("SUPABASE_SECRET_KEY", "sk");
    const body = await (await GET()).json();
    expect(body).toEqual({ status: "ok", service: "estudio-ia", missing_config: [] });
  });
});
