import { describe, expect, it } from "vitest";
import { INITIAL_STATE, intervalLabel, schedule } from "./scheduler";

describe("schedule", () => {
  it("'otra vez' reinicia a mañana y baja la facilidad", () => {
    const s = schedule({ intervalDays: 10, ease: 2.5, reps: 4 }, "again");
    expect(s).toEqual({ intervalDays: 1, ease: 2.3, reps: 0 });
  });
  it("crece el intervalo con aciertos consecutivos", () => {
    const a = schedule(INITIAL_STATE, "good");
    const b = schedule(a, "good");
    const c = schedule(b, "good");
    expect([a.intervalDays, b.intervalDays]).toEqual([1, 3]);
    expect(c.intervalDays).toBeGreaterThan(b.intervalDays);
  });
  it("'fácil' avanza más que 'bien' y 'difícil' menos", () => {
    const base = { intervalDays: 10, ease: 2.5, reps: 3 };
    expect(schedule(base, "easy").intervalDays).toBeGreaterThan(schedule(base, "good").intervalDays);
    expect(schedule(base, "hard").intervalDays).toBeLessThan(schedule(base, "good").intervalDays);
  });
  it("la facilidad nunca baja de 1.3", () => {
    let s = INITIAL_STATE;
    for (let i = 0; i < 20; i++) s = schedule(s, "again");
    expect(s.ease).toBe(1.3);
  });
});

describe("intervalLabel", () => {
  it("formatea en español", () => {
    expect(intervalLabel(1)).toBe("mañana");
    expect(intervalLabel(6)).toBe("en 6 días");
    expect(intervalLabel(65)).toBe("en 2 meses");
  });
});
