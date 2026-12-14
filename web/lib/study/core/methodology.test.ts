import { describe, expect, it } from "vitest";
import { chooseMethodology, DOMAINS, METHODOLOGIES } from "./methodology";

describe("chooseMethodology", () => {
  it("cada dominio tiene metodología", () => {
    expect(Object.keys(METHODOLOGIES).sort()).toEqual([...DOMAINS].sort());
  });
  it("medicina usa recuerdo activo con casos clínicos", () => {
    expect(chooseMethodology("medicina_salud", 0.9).methodology.id).toBe("recuerdo-activo-casos");
  });
  it("baja confianza, dominio desconocido o NaN -> general", () => {
    expect(chooseMethodology("matematica", 0.4).domain).toBe("general");
    expect(chooseMethodology("astrologia", 0.99).domain).toBe("general");
    expect(chooseMethodology("matematica", Number.NaN).domain).toBe("general");
  });
});
