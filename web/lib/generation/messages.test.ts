import { describe, expect, it } from "vitest";
import { cardsMessage, resumeLabel } from "./messages";

describe("cardsMessage", () => {
  it("dice cuántas salieron y cuántas se omitieron por repetidas", () => {
    expect(cardsMessage({ created: 20, requested: 20, duplicates: 3 })).toBe("Se crearon 20 tarjetas nuevas (omitimos 3 muy parecidas a otras).");
    expect(cardsMessage({ created: 1, requested: 1 })).toBe("Se creó 1 tarjeta nueva.");
  });
  it("explica por qué salieron menos de las pedidas", () => {
    expect(cardsMessage({ created: 12, requested: 20, warnings: ["incompleto"] })).toContain("12 de las 20");
    expect(cardsMessage({ created: 12, requested: 20, warnings: ["incompleto"] })).toContain("la IA dejó de responder");
    expect(cardsMessage({ created: 6, requested: 20 })).toContain("no daba para más");
  });
  it("sin tarjetas nuevas distingue lo repetido de lo que no se pudo respaldar", () => {
    expect(cardsMessage({ created: 0, duplicates: 4 })).toContain("ya lo tenías");
    expect(cardsMessage({ created: 0 })).toContain("No se crearon tarjetas");
  });
});

describe("resumeLabel", () => {
  const now = new Date("2026-12-28T21:00:00Z"); // 16:00 en Lima
  it("muestra la hora local y si es hoy, mañana u otro día", () => {
    expect(resumeLabel("2026-12-28T23:30:00Z", now, "America/Lima")).toBe("hoy a las 18:30");
    expect(resumeLabel("2026-12-29T08:10:00Z", now, "America/Lima")).toBe("mañana a las 03:10");
    expect(resumeLabel("2026-12-31T08:10:00Z", now, "America/Lima")).toBe("el jueves a las 03:10");
  });
});
