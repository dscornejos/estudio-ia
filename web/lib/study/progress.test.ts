import { describe, expect, it } from "vitest";
import { computeProgress } from "./progress";

const now = new Date("2026-12-14T12:00:00Z");
const iso = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString();
const T1 = "t1";

describe("computeProgress", () => {
  it("sin datos devuelve todo en cero", () => {
    const p = computeProgress({ cards: [], answers: [], topics: [], now });
    expect(p.topics).toEqual([]);
    expect(p.totals).toEqual({ cards: 0, mastered: 0, due: 0, waiting: 0 });
    expect(p.upcoming.every((u) => u.count === 0)).toBe(true);
  });

  it("clasifica tarjetas y calcula dominio por tema", () => {
    const p = computeProgress({
      topics: [{ id: T1, name: "Ciclo cardíaco" }],
      cards: [
        { topic_id: T1, due_at: iso(-1), interval_days: 0, reps: 0, last_reviewed_at: null }, // nueva y vencida
        { topic_id: T1, due_at: iso(3), interval_days: 3, reps: 2, last_reviewed_at: iso(-1) }, // aprendiendo
        { topic_id: T1, due_at: iso(30), interval_days: 30, reps: 4, last_reviewed_at: iso(-1) }, // dominada
      ],
      answers: [],
      now,
    });
    const t = p.topics[0];
    expect(t).toMatchObject({ name: "Ciclo cardíaco", cards: 3, new: 1, learning: 1, mastered: 1, due: 1, mock_accuracy: null });
    expect(t.domain).toBe(Math.round(((0 + 3 / 21 + 1) / 3) * 100));
    expect(p.totals).toEqual({ cards: 3, mastered: 1, due: 1, waiting: 0 });
  });

  it("una tarjeta fallada está aprendiéndose, no es nueva", () => {
    const p = computeProgress({ topics: [{ id: T1, name: "A" }], cards: [{ topic_id: T1, due_at: iso(0), interval_days: 0, reps: 0, last_reviewed_at: iso(-1) }], answers: [], now });
    expect(p.topics[0]).toMatchObject({ new: 0, learning: 1 });
  });

  it("promedia tarjetas y simulacros; tema desconocido va a «Sin tema»", () => {
    const p = computeProgress({
      topics: [{ id: T1, name: "A" }],
      cards: [{ topic_id: T1, due_at: iso(40), interval_days: 40, reps: 5, last_reviewed_at: iso(-1) }],
      answers: [
        { topic_id: T1, correct: true },
        { topic_id: T1, correct: false },
        { topic_id: "borrado", correct: true },
      ],
      now,
    });
    const a = p.topics.find((t) => t.name === "A")!;
    expect(a.domain).toBe(75); // (1 + 0.5) / 2
    const none = p.topics.find((t) => t.topic_id === null)!;
    expect(none).toMatchObject({ name: "Sin tema", mock_accuracy: 1, domain: 100, cards: 0 });
    expect(p.topics[0].name).toBe("A"); // 75 antes que 100
  });

  it("agrupa próximos repasos por día; lo vencido cuenta hoy y lo lejano no aparece", () => {
    const p = computeProgress({
      topics: [],
      cards: [
        { topic_id: null, due_at: iso(-5), interval_days: 1, reps: 1, last_reviewed_at: iso(-1) },
        { topic_id: null, due_at: iso(0.5), interval_days: 1, reps: 1, last_reviewed_at: iso(-1) },
        { topic_id: null, due_at: iso(2.2), interval_days: 3, reps: 2, last_reviewed_at: iso(-1) },
        { topic_id: null, due_at: iso(20), interval_days: 20, reps: 3, last_reviewed_at: iso(-1) },
      ],
      answers: [],
      now,
    });
    expect(p.upcoming.map((u) => u.count)).toEqual([2, 0, 1, 0, 0, 0, 0]);
  });

  it("un mazo grande recién importado entra al ritmo de la meta diaria, después de los repasos", () => {
    const fresh = Array.from({ length: 100 }, () => ({ topic_id: null, due_at: iso(0), interval_days: 0, reps: 0, last_reviewed_at: null }));
    const seen = (day: number) => ({ topic_id: null, due_at: iso(day), interval_days: 1, reps: 1, last_reviewed_at: iso(-1) });
    const p = computeProgress({ topics: [], cards: [...fresh, seen(-1), seen(-1), seen(1)], answers: [], now, pace: { daily: 30, done: 8 } });
    // Hoy: 2 repasos y 20 nuevas (30 - 8 ya hechas - 2); mañana 1 y 29; luego 30, y las 21 que quedan.
    expect(p.totals).toMatchObject({ due: 22, waiting: 80 });
    expect(p.upcoming.map((u) => u.count)).toEqual([22, 30, 30, 21, 0, 0, 0]);
  });

  it("con la meta cumplida no pide nuevas, pero sí los repasos vencidos", () => {
    const p = computeProgress({
      topics: [], answers: [], now, pace: { daily: 30, done: 45 },
      cards: [
        { topic_id: null, due_at: iso(0), interval_days: 0, reps: 0, last_reviewed_at: null },
        { topic_id: null, due_at: iso(-1), interval_days: 1, reps: 1, last_reviewed_at: iso(-2) },
      ],
    });
    expect(p.totals).toMatchObject({ due: 1, waiting: 1 });
  });
});
