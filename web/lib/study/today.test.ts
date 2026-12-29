import { describe, expect, it } from "vitest";
import { activity, dailyGoal, dayStart, pickToday, type TodayCourse } from "./today";

// 15:00 UTC = 10:00 en Lima del 20 de diciembre.
const now = new Date("2026-12-20T15:00:00Z");
const review = (iso: string, id = "a") => ({ reviewed_at: iso, study_item_id: id });

describe("activity", () => {
  it("sin repasos: cero y semana vacía", () => {
    const a = activity([], now);
    expect([a.today, a.streak]).toEqual([0, 0]);
    expect(a.week).toHaveLength(7);
    expect(a.week.every((d) => !d.active)).toBe(true);
    expect(a.week[6]).toMatchObject({ key: "2026-12-20", initial: "D" });
  });
  it("usa el día de Lima y cuenta tarjetas distintas", () => {
    // 03:00 UTC del 20 todavía es 19 en Lima.
    const a = activity([review("2026-12-20T03:00:00Z"), review("2026-12-20T14:00:00Z"), review("2026-12-20T14:05:00Z"), review("2026-12-20T14:06:00Z", "b")], now);
    expect(a.today).toBe(2);
    expect(a.streak).toBe(2);
  });
  it("la racha sigue viva hasta que termina el día", () => {
    expect(activity([review("2026-12-19T15:00:00Z"), review("2026-12-18T15:00:00Z")], now).streak).toBe(2);
    expect(activity([review("2026-12-18T15:00:00Z")], now).streak).toBe(0);
  });
});

describe("dailyGoal", () => {
  it("no pide más de lo que hay ni más que la sesión elegida", () => {
    expect(dailyGoal(30, 0, 8)).toBe(8);
    expect(dailyGoal(30, 10, 100)).toBe(30);
    expect(dailyGoal(30, 0, 0)).toBe(0);
  });
});

describe("pickToday", () => {
  const c = (id: string, over: Partial<TodayCourse> = {}): TodayCourse => ({ id, name: id, due: 0, waiting: 0, cards: 10, materials: 1, examDays: null, ...over });
  it("sin cursos no propone nada", () => expect(pickToday([])).toBeNull());
  it("primero lo vencido con el examen más cercano", () => {
    const r = pickToday([c("a", { due: 50 }), c("b", { due: 2, examDays: 3 })]);
    expect(r?.courseId).toBe("b");
    expect(r?.href).toBe("/estudio/b/flashcards");
  });
  it("sin examen, el que más tiene pendiente", () => expect(pickToday([c("a", { due: 1 }), c("b", { due: 9 })])?.courseId).toBe("b"));
  it("completa un curso a medias", () => {
    expect(pickToday([c("a"), c("b", { cards: 0, materials: 0 })])?.cta).toBe("Subir material");
    expect(pickToday([c("a", { cards: 0 })])?.cta).toBe("Crear flashcards");
  });
  it("al día con tarjetas nuevas en espera: ofrece adelantarlas, no la práctica que no las cuenta", () => {
    expect(pickToday([c("a"), c("b", { waiting: 1120 })])).toMatchObject({ courseId: "b", href: "/estudio/b/flashcards", cta: "Ver nuevas" });
  });
  it("el día empieza a medianoche de Lima", () => {
    expect(dayStart(new Date("2026-12-20T03:00:00Z"))).toBe("2026-12-19T05:00:00.000Z");
    expect(dayStart(now)).toBe("2026-12-20T05:00:00.000Z");
  });
  it("al día: práctica extra", () => expect(pickToday([c("a")])?.href).toBe("/estudio/a/flashcards?practica=1"));
});
