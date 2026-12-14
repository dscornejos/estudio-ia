import { describe, expect, it } from "vitest";
import { redirectBase } from "./redirect";

const env = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pk",
  SITE_URL: "http://127.0.0.1:3000",
  LOGIN_THROTTLE_SECRET: "x".repeat(32),
};

describe("redirectBase", () => {
  it("usa SITE_URL aunque la petición llegue por otro host", () => {
    const url = new URL("/cuenta", redirectBase("http://localhost:3000/auth/confirm?code=x", env));
    expect(url.origin).toBe("http://127.0.0.1:3000");
  });

  it("no necesita la clave de IA", () => {
    expect(redirectBase("http://localhost:3000/x", env)).toBe("http://127.0.0.1:3000");
  });

  it("sin configuración cae en la URL de la petición", () => {
    expect(redirectBase("http://localhost:3000/x", {})).toBe("http://localhost:3000/x");
  });
});
