import { describe, expect, it } from "vitest";
import type { TechniqueCounts } from "../techniques";
import type { TodayAction } from "../today";
import { activityFor, examAside, examToday, type ActivityContext } from "./activity";
import { examPath, type PathTask, type PathTopic } from "./path";

const counts: TechniqueCounts = { cards: 9, questions: 5, stepped: 2, cases: 1, gaps: 5, topics: 1 };
const ctx = (over: Partial<ActivityContext> = {}): ActivityContext => ({ courseId: "c", domain: "medicina_salud", recommendations: [], byTopic: new Map([["a", counts]]), topics: [{ id: "a", questions: 5, sessions: 0 }], ...over });
const task = (over: Partial<Extract<PathTask, { kind: "tema" }>> = {}): PathTask => ({ kind: "tema", topicId: "a", name: "Corazón", step: "nuevo", again: false, minutes: 20, done: false, ...over });

describe("activityFor", () => {
  it("primera vez, una técnica del tema; al volver, ejercicios de ese tema", () => {
    expect(activityFor(task(), ctx()).href).toBe("/estudio/c/tecnicas/caso-por-etapas?tema=a");
    expect(activityFor(task({ again: true }), ctx({ topics: [{ id: "a", questions: 5, sessions: 1 }] })).href).toBe("/estudio/c/ejercicios?tema=a");
  });
  it("nunca propone gastar IA ni una técnica sin material", () => {
    const poor = { ...counts, questions: 0, stepped: 0, cases: 0, gaps: 0 };
    for (let sessions = 0; sessions < 8; sessions++) {
      const href = activityFor(task(), ctx({ byTopic: new Map([["a", poor]]), topics: [{ id: "a", questions: 0, sessions }] })).href;
      expect(href).toBe("/estudio/c/tecnicas/recuerdo-libre?tema=a");
    }
  });
  it("sin el detalle por tema: ejercicios si hay, si no recuerdo libre", () => {
    expect(activityFor(task(), ctx({ byTopic: undefined })).href).toContain("ejercicios");
    expect(activityFor(task(), ctx({ byTopic: undefined, topics: [{ id: "a", questions: 0, sessions: 0 }] })).href).toContain("recuerdo-libre");
  });
});

describe("examToday", () => {
  const action: TodayAction = { courseId: "c", title: "Repasa 5 tarjetas de Anatomía", why: "Porque sí.", href: "/x", cta: "Empezar repaso" };
  const topic: PathTopic = { id: "a", name: "Corazón", cards: 9, questions: 5, answers: 0, measured: null, belief: null, sessions: 0, yesterday: false, done: false };
  const path = (examDays: number, done = false, studyDays = [1, 2, 3, 4, 5, 6, 7]) => examPath({ examDays, weekday: 1, studyDays, minutes: 45, dailyCards: 30, topics: [{ ...topic, done }], questions: 0, sinceDays: 0, mockDays: [], activeDays: [], techniquesToday: [] });
  const run = (due: number, examDays: number, done = false, days?: number[]) => examToday(action, { due, examDays, courseName: "Anatomía", path: path(examDays, done, days), activity: (t) => activityFor(t, ctx()) });
  it("con repasos, van primero y luego el tema del día", () => {
    expect(run(5, 10)).toMatchObject({ title: action.title, href: "/x", next: { label: "Estudia «Corazón»" } });
  });
  it("sin repasos, el tema del día es la portada", () => expect(run(0, 10)).toMatchObject({ title: "Estudia «Corazón», de Anatomía", cta: "Empezar" }));
  it("hecho lo de hoy, lo dice", () => expect(run(0, 10, true).title).toBe("Listo por hoy con Anatomía"));
  it("si toca repasar otro curso, lo del examen va después", () => {
    const p = path(10);
    expect(examAside({ ...action, courseId: "otro" }, { courseName: "Anatomía", path: p, activity: (t) => activityFor(t, ctx()) }).next).toEqual({ label: "Estudia «Corazón», de Anatomía", href: activityFor(p.days[0].tasks[0], ctx()).href });
  });
  it("día de descanso", () => expect(run(0, 10, false, [3]).title).toBe("Hoy descansas de Anatomía"));
  it("el día del examen no manda a repasar tarjetas", () => expect(run(5, 0)).toMatchObject({ title: "Hoy es tu examen de Anatomía", cta: "Repaso exprés" }));
});
