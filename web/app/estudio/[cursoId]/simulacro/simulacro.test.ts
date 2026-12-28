import { describe, expect, it } from "vitest";
import type { ApiCorrection } from "@/lib/generation/client";
import { openAttempt } from "./draft";
import { byTopic, totals } from "./results";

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
