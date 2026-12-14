import { describe, expect, it } from "vitest";
import { daysUntil, suggest, type SuggestionInput } from "./suggestions";

const base: SuggestionInput = { hasMaterial: true, hasPlan: true, hasPastExam: true, cards: 10, due: 0, mocksTaken: 1, weakest: null, daysToExam: null };
const ids = (i: Partial<SuggestionInput>) => suggest({ ...base, ...i }).map((s) => s.id);

describe("suggest", () => {
  it("sin material solo pide subirlo", () => expect(ids({ hasMaterial: false, hasPlan: false, cards: 0 })).toEqual(["material"]));
  it("curso nuevo: plan, tarjetas y examen pasado", () =>
    expect(ids({ hasPlan: false, cards: 0, mocksTaken: 0, hasPastExam: false })).toEqual(["plan", "tarjetas", "examen"]));
  it("con el examen cerca prioriza repaso y simulacro", () =>
    expect(ids({ due: 4, daysToExam: 3, weakest: { name: "IECA", domain: 20 } })).toEqual(["repaso", "simulacro", "debil"]));
  it("un tema con buen dominio no se sugiere", () => expect(ids({ weakest: { name: "IECA", domain: 60 } })).toEqual(["aldia"]));
  it("nunca pasa de tres", () =>
    expect(ids({ hasPlan: false, due: 1, mocksTaken: 0, hasPastExam: false, weakest: { name: "x", domain: 1 } })).toHaveLength(3));
});

describe("daysUntil", () => {
  // 03:00 UTC del 15 todavía es el 14 en Lima.
  const now = new Date("2026-12-15T03:00:00Z");
  it("cuenta días de calendario en Lima", () => {
    expect(daysUntil("2026-12-14", now)).toBe(0);
    expect(daysUntil("2026-12-20", now)).toBe(6);
  });
  it("sin fecha o pasada es null", () => {
    expect(daysUntil(null, now)).toBeNull();
    expect(daysUntil("2026-12-13", now)).toBeNull();
  });
});
