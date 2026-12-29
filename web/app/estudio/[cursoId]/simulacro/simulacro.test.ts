import { describe, expect, it } from "vitest";
import type { ApiCorrection } from "@/lib/generation/client";
import { expiredAttempt, openAttempt } from "./draft";
import { autoScore, byTopic, totals } from "./results";

type Q = ApiCorrection["questions"][number];
const q = (topic: string | null, correct: boolean | null, self: number | null = null, points = 1) => ({ position: 1, points, answer: null, topic, correct, self, item: {} }) as unknown as Q;

describe("resultado del simulacro", () => {
  const qs = [q("IECA", true), q("IECA", false), q("Diuréticos", true), q(null, null, 0.5), q("IECA", null)];
  it("suma lo corregido y lo autoevaluado, y cuenta lo que falta", () => {
    expect(totals(qs)).toEqual({ score: 2.5, max: 4, pct: 63, pending: 1 });
    expect(totals([q("a", null)])).toMatchObject({ pct: null, pending: 1 });
  });
  it("ordena los temas del más flojo al más fuerte", () => {
    expect(byTopic(qs).map((t) => [t.name, t.pct])).toEqual([["IECA", 50], ["Sin tema", 50], ["Diuréticos", 100]]);
  });
});

describe("openAttempt", () => {
  const now = "2026-12-28T20:00:00Z";
  it("retoma el intento sin entregar al que le queda tiempo", () => {
    const open = { id: "a", started_at: "2026-12-28T19:50:00Z", submitted_at: null };
    expect(openAttempt([open], 30, now)).toEqual({ id: "a", leftMs: 20 * 60_000 });
    expect(openAttempt([open], 10, now)).toBeNull();
    expect(openAttempt([{ ...open, submitted_at: now }], 30, now)).toBeNull();
  });
});

describe("expiredAttempt", () => {
  const now = "2026-12-28T20:00:00Z";
  const drafts: Record<string, Record<string, string>> = { viejo: { q1: "A" }, ultimo: { q1: "A", q2: "B", q3: " " } };
  const read = (id: string) => ({ answers: drafts[id] ?? {}, marked: [] });
  const viejo = { id: "viejo", started_at: "2026-12-28T10:00:00Z", submitted_at: null };
  const ultimo = { id: "ultimo", started_at: "2026-12-28T19:00:00Z", submitted_at: null };
  it("ofrece entregar el último intento vencido que conserva respuestas", () => {
    expect(expiredAttempt([viejo, ultimo], 30, now, read)).toEqual({ id: "ultimo", answered: 2 });
  });
  it("no ofrece nada si sigue en plazo, ya se entregó o no hay respuestas guardadas", () => {
    expect(expiredAttempt([ultimo], 90, now, read)).toBeNull();
    expect(expiredAttempt([{ ...ultimo, submitted_at: now }], 30, now, read)).toBeNull();
    expect(expiredAttempt([{ ...ultimo, id: "vacio" }], 30, now, read)).toBeNull();
  });
});

describe("corregir solo un problema del simulacro", () => {
  const ex = (answer: string | null, back = "4.9 L/min", correct: boolean | null = null) => ({ ...q("GC", correct), answer, item: { type: "exercise", back } }) as unknown as Q;
  it("mira la última línea escrita", () => {
    expect(autoScore(ex("GC = 70 * 70\n4900 mL/min\n"))).toBe(1);
    expect(autoScore(ex("4.9 L/min\n12 L/min"))).toBe(0);
  });
  it("deja a la persona lo dudoso, lo vacío y lo que no es un número", () => {
    for (const x of [ex("4.9"), ex("no me salió nada"), ex(null), ex("  "), ex("5", "Aumenta la precarga"), ex("4.9 L/min", "4.9 L/min", true)]) expect(autoScore(x)).toBeNull();
  });
});
