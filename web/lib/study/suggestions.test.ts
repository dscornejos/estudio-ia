import { describe, expect, it } from "vitest";
import { daysUntil, suggest, weakestTopic, type SuggestionInput } from "./suggestions";

const base: SuggestionInput = { hasMaterial: true, hasPlan: true, hasPastExam: true, cards: 10, due: 0, mocksTaken: 1, weakest: null, daysToExam: null };
const ids = (i: Partial<SuggestionInput>) => suggest({ ...base, ...i }).map((s) => s.id);

describe("suggest", () => {
  it("sin material solo pide subirlo", () => expect(ids({ hasMaterial: false, hasPlan: false, cards: 0 })).toEqual(["material"]));
  it("con tarjetas importadas y sin material, primero repasar", () => {
    expect(ids({ hasMaterial: false, hasPlan: false, due: 30 })).toEqual(["repaso", "material"]);
    expect(ids({ hasMaterial: false, hasPlan: false })).toEqual(["material"]);
  });
  it("curso nuevo: plan, tarjetas y examen pasado", () =>
    expect(ids({ hasPlan: false, cards: 0, mocksTaken: 0, hasPastExam: false })).toEqual(["plan", "tarjetas", "examen"]));
  it("con el examen cerca prioriza repaso y simulacro", () =>
    expect(ids({ due: 4, daysToExam: 3, weakest: { name: "IECA", pct: 20 } })).toEqual(["repaso", "simulacro", "debil"]));
  it("con camino al examen manda lo de hoy, no otro simulacro ni otro tema", () => {
    const path = [{ title: "Gasto cardíaco", why: "Tema nuevo. Recuerdo libre", tab: "tecnicas/recuerdo-libre?tema=t1", cta: "Empezar" }];
    const near = { daysToExam: 6, weakest: { name: "IECA", pct: 20 }, mocksTaken: 0 };
    expect(ids({ ...near, due: 4, path })).toEqual(["repaso", "camino-0"]);
    expect(suggest({ ...base, ...near, path: [] })).toMatchObject([{ id: "aldia", tab: "plan" }]);
  });
  it("al día si no hay tema flojo", () => expect(ids({})).toEqual(["aldia"]));
  it("nunca pasa de tres", () =>
    expect(ids({ hasPlan: false, due: 1, mocksTaken: 0, hasPastExam: false, weakest: { name: "x", pct: 1 } })).toHaveLength(3));
});

describe("weakestTopic", () => {
  const t = (name: string, measured: number | null, answers = 4, belief: "flojo" | "dominado" | null = null) => ({ name, measured, answers, belief });
  it("elige el de menos aciertos con respuestas suficientes", () => {
    expect(weakestTopic([t("A", 0.5), t("B", 0.2), t("C", 0, 3)])).toEqual({ name: "B", pct: 20 });
  });
  it("no señala lo que va bien ni lo marcado como dominado", () => {
    expect(weakestTopic([t("A", 0.9), t("B", 0, 9, "dominado")])).toBeNull();
  });
  it("respeta lo marcado como flojo aunque falten respuestas", () => {
    expect(weakestTopic([t("A", null, 0, "flojo"), t("B", 0.9)])).toEqual({ name: "A", pct: null });
  });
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
