import { describe, expect, it } from "vitest";
import { fieldErrors, newPasswordSchema, parseSignup, safeNext } from "./validation";

function form(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

const valid = {
  email: "ana@example.test",
  password: "clave-segura-1",
  display_name: "Ana",
  age: "16_o_mas",
  accept_terms: "on",
};

describe("parseSignup", () => {
  it("acepta un registro válido con el consentimiento opcional desmarcado", () => {
    const r = parseSignup(form(valid));
    expect(r.success).toBe(true);
    expect(r.data?.product_emails).toBe(false);
  });
  it("exige aceptar términos y privacidad", () => {
    const { accept_terms: _omit, ...rest } = valid;
    void _omit;
    const r = parseSignup(form(rest));
    expect(r.success).toBe(false);
    expect(fieldErrors(r.error!).accept_terms).toBeDefined();
  });
  it("exige responder la pregunta de edad", () => {
    const r = parseSignup(form({ ...valid, age: "" }));
    expect(fieldErrors(r.error!).age).toBe("Indica si tienes 16 años o más.");
  });
  it("rechaza contraseñas débiles", () => {
    expect(parseSignup(form({ ...valid, password: "corta1" })).success).toBe(false);
    expect(parseSignup(form({ ...valid, password: "solamenteletras" })).success).toBe(false);
  });
});

describe("newPasswordSchema", () => {
  it("exige que coincidan", () => {
    expect(newPasswordSchema.safeParse({ password: "clave-segura-1", confirm: "otra" }).success).toBe(false);
  });
});

describe("safeNext", () => {
  it("bloquea redirecciones abiertas", () => {
    expect(safeNext("/actualizar-clave")).toBe("/actualizar-clave");
    expect(safeNext("https://malo.test")).toBe("/cuenta");
    expect(safeNext("//malo.test")).toBe("/cuenta");
    expect(safeNext("/\\malo.test")).toBe("/cuenta");
    expect(safeNext("/\t/malo.test")).toBe("/cuenta");
    expect(safeNext("/\n/malo.test")).toBe("/cuenta");
    expect(safeNext(null)).toBe("/cuenta");
  });
});
