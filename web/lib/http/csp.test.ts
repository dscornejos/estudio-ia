import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "./csp";

describe("contentSecurityPolicy", () => {
  it("permite subir a Supabase y nada más fuera del propio dominio", () => {
    const csp = contentSecurityPolicy("https://abc.supabase.co/ruta", false);
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co;");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/\*|ws:/);
  });

  it("en desarrollo permite la recarga en vivo; una URL mal escrita no rompe la cabecera", () => {
    expect(contentSecurityPolicy("no es una url", true)).toContain("connect-src 'self' ws:;");
  });
});
