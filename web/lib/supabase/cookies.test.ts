import { createServerClient } from "@supabase/ssr";
import { describe, expect, it } from "vitest";
import { sessionCookieOptions } from "./cookies";

const session = (n: number) => ({
  access_token: `x.${Buffer.from(JSON.stringify({ sub: "u", exp: 4102444800 })).toString("base64url")}.y`,
  refresh_token: `r${n}`,
  token_type: "bearer",
  expires_in: 3600,
  expires_at: 4102444800,
  user: { id: "u", email: "a@example.test" },
});

describe("cookies de sesión (REQ-004)", () => {
  it.each([
    ["https://estudiora.example", true],
    ["http://127.0.0.1:3000", false],
  ])("%s → HttpOnly, SameSite=Lax, Secure=%s", async (site, secure) => {
    const written: { name: string; options: Record<string, unknown> }[] = [];
    const sb = createServerClient("http://supabase.test", "clave-publica", {
      cookieOptions: sessionCookieOptions(site),
      cookies: { getAll: () => [], setAll: (cs) => void written.push(...(cs as typeof written)) },
      global: { fetch: async () => Response.json(session(1)) },
    });
    const { error } = await sb.auth.signInWithPassword({ email: "a@example.test", password: "clave" });
    expect(error).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    expect(written.length).toBeGreaterThan(0);
    for (const c of written) expect(c.options).toMatchObject({ httpOnly: true, sameSite: "lax", secure, path: "/" });
  });
});
