import { describe, expect, it } from "vitest";
import { examPath, laterWeeks, stateOf, type PathInput, type PathTask, type PathTopic } from "./path";

const topic = (id: string, over: Partial<PathTopic> = {}): PathTopic => ({ id, name: id, cards: 10, questions: 5, answers: 0, measured: null, belief: null, sessions: 0, yesterday: false, done: false, ...over });
const topics = (n: number, over: Partial<PathTopic> = {}) => Array.from({ length: n }, (_, i) => topic(`t${i + 1}`, over));
const input = (over: Partial<PathInput> = {}): PathInput => ({
  examDays: 14, weekday: 1, studyDays: [1, 2, 3, 4, 5, 6, 7], minutes: 45, dailyCards: 30, topics: topics(5), questions: 25, sinceDays: 0, mockDays: [], activeDays: [], techniquesToday: [], ...over,
});
const themes = (tasks: PathTask[]) => tasks.flatMap((t) => (t.kind === "tema" ? [t.topicId] : []));
const allThemes = (p: ReturnType<typeof examPath>) => p.days.flatMap((d) => themes(d.tasks));
const mockDays = (p: ReturnType<typeof examPath>) => p.days.filter((d) => d.tasks.some((t) => t.kind === "simulacro")).map((d) => d.inDays);

describe("reparto", () => {
  it("ve cada tema nuevo dos veces: primero todos en el orden del material", () => {
    const p = examPath(input());
    expect(p.verdict).toBe("completo");
    const seen = allThemes(p);
    expect(seen.slice(0, 5)).toEqual(["t1", "t2", "t3", "t4", "t5"]);
    for (const t of topics(5)) expect(seen.filter((x) => x === t.id).length).toBeGreaterThanOrEqual(2);
  });
  it("termina con la víspera ligera y el examen, sin temas nuevos", () => {
    const [eve, exam] = examPath(input()).days.slice(-2);
    expect([eve.kind, exam.kind]).toEqual(["vispera", "examen"]);
    expect(themes([...eve.tasks, ...exam.tasks])).toEqual([]);
  });
  it("respeta los días elegidos", () => {
    const p = examPath(input({ studyDays: [1, 3] }));
    expect(p.days.filter((d) => d.kind === "estudio").every((d) => [1, 3].includes(d.weekday))).toBe(true);
    expect(p.days.filter((d) => d.kind === "descanso").every((d) => d.tasks.length === 0)).toBe(true);
  });
  it("no repite un tema dos días seguidos si hay otro", () => {
    const days = examPath(input({ topics: topics(3) })).days.filter((d) => d.kind === "estudio").map((d) => themes(d.tasks));
    days.slice(1).forEach((t, i) => expect(t.some((x) => days[i].includes(x))).toBe(false));
  });
  it("lo dominado no gasta tiempo mientras falte algo", () => {
    const seen = allThemes(examPath(input({ examDays: 4, minutes: 30, topics: [topic("ok", { measured: 0.95, answers: 9 }), topic("mal", { measured: 0.3, answers: 9 })] })));
    expect(seen[0]).toBe("mal");
  });
});

describe("si no alcanza el tiempo", () => {
  it("lo dice, deja fuera lo que menos material tiene y propone cuánto haría falta", () => {
    const list = [...topics(6), topic("corto", { cards: 3, questions: 0 })];
    const p = examPath(input({ examDays: 5, minutes: 30, topics: list, questions: 0 }));
    expect(p.verdict).toBe("no_alcanza");
    expect(p.left).toContain("corto");
    expect(allThemes(p)).toHaveLength(4);
    expect(p.left).toHaveLength(3);
    expect(p.suggest!.minutes).toBeGreaterThan(30);
  });
  it("una vuelta a todo antes que dos a unos pocos", () => {
    const p = examPath(input({ examDays: 7, minutes: 20, topics: topics(6), questions: 0 }));
    expect(p.verdict).toBe("una_vez");
    expect(new Set(allThemes(p)).size).toBe(6);
  });
  it("sin más tiempo posible, no promete nada", () => {
    expect(examPath(input({ examDays: 2, topics: topics(40), questions: 0 })).suggest).toBeNull();
  });
});

describe("replanificar", () => {
  it("cuenta los días de estudio perdidos, sin los de descanso", () => {
    // Hoy lunes; estudia lunes, miércoles y viernes; lo último fue el miércoles.
    expect(examPath(input({ studyDays: [1, 3, 5], sinceDays: 10, activeDays: [-5] })).missed).toBe(1);
    expect(examPath(input({ sinceDays: 2 })).missed).toBe(2);
    expect(examPath(input({ sinceDays: 9, activeDays: [-1] })).missed).toBe(0);
  });
  it("tras un atraso, lo pendiente cabe en los días que quedan", () => {
    const late = examPath(input({ examDays: 7, sinceDays: 7, minutes: 60, topics: topics(6), questions: 0 }));
    expect(new Set(allThemes(late)).size).toBe(6);
    expect(Math.max(...late.days.map((d) => themes(d.tasks).length))).toBeGreaterThan(1);
  });
  it("lo ya trabajado espera a que se vean los demás", () => {
    const list = topics(4).map((t, i) => (i < 2 ? { ...t, sessions: 1 } : t));
    const first = examPath(input({ topics: list })).days[0];
    expect(themes(first.tasks)).toEqual(["t3"]);
  });
});

describe("día tras día, haciendo solo lo que toca", () => {
  /** Vive el camino entero: cada día hace sus temas y vuelve a calcular al siguiente. */
  function live(list: PathTopic[], over: Partial<PathInput>, after: (t: PathTopic) => PathTopic = (t) => t) {
    let now = list;
    const done: string[][] = [];
    const verdicts: string[] = [];
    const total = over.examDays!;
    for (let day = 0; day <= total - 2; day++) {
      const p = examPath(input({ ...over, topics: now, examDays: total - day, weekday: (day % 7) + 1, sinceDays: day, activeDays: day ? [-1] : [], questions: 0 }));
      const today = themes(p.days[0].tasks);
      done.push(today);
      verdicts.push(p.verdict);
      now = now.map((t) => (today.includes(t.id) ? after({ ...t, sessions: t.sessions + 1, yesterday: true }) : { ...t, yesterday: false }));
    }
    return { done, verdicts };
  }
  it("cumple lo que prometió el primer día", () => {
    const r = live(topics(8), { examDays: 9, minutes: 30 });
    expect(new Set(r.done.flat()).size).toBe(8);
    expect(r.verdicts).not.toContain("no_alcanza");
  });
  it("fallar mucho en un tema no deja los demás sin ver", () => {
    const r = live(topics(8), { examDays: 20 }, (t) => ({ ...t, answers: 9, measured: 0.4 }));
    expect(new Set(r.done.flat()).size).toBe(8);
    r.done.slice(1).forEach((d, i) => expect(d.some((x) => r.done[i].includes(x))).toBe(false));
  });
  it("un tema marcado como flojo vuelve más, sin acaparar", () => {
    const r = live([topic("a", { belief: "flojo" }), topic("b"), topic("c"), topic("d")], { examDays: 11 });
    expect(new Set(r.done.flat()).size).toBe(4);
    expect(r.done.flat().filter((x) => x === "a").length).toBeLessThanOrEqual(5);
  });
});

describe("el día no cambia mientras se hace", () => {
  it("terminar una tarea la marca, no la reemplaza", () => {
    const a = examPath(input());
    const b = examPath(input({ topics: topics(5).map((t) => ({ ...t, done: t.id === "t1" })) }));
    expect(themes(b.days[0].tasks)).toEqual(themes(a.days[0].tasks));
    expect(b.days[0].tasks[0].done).toBe(true);
    expect(b.days.slice(1)).toEqual(a.days.slice(1));
  });
});

describe("simulacros", () => {
  it("dos días antes y uno por semana hacia atrás", () => expect(mockDays(examPath(input({ examDays: 20 })))).toEqual([4, 11, 18]));
  it("si ese día no estudia, el anterior que sí", () => {
    // Lunes + 12 = sábado; estudia de lunes a viernes.
    expect(mockDays(examPath(input({ examDays: 14, studyDays: [1, 2, 3, 4, 5] })))).toEqual([4, 11]);
  });
  it("recupera el que no se hizo, y no pide otro si ya se hizo", () => {
    const base = { examDays: 8, sinceDays: 10 };
    const p = examPath(input(base));
    expect(mockDays(p)).toEqual([0, 6]);
    expect(p.days[0].tasks[0]).toMatchObject({ kind: "simulacro", late: true, done: false });
    expect(mockDays(examPath(input({ ...base, mockDays: [-1] })))).toEqual([6]);
    expect(examPath(input({ ...base, mockDays: [0] })).days[0].tasks[0]).toMatchObject({ kind: "simulacro", done: true });
  });
  it("sin preguntas no lleva a un simulacro vacío", () => expect(mockDays(examPath(input({ questions: 0 })))).toEqual([]));
});

describe("bordes", () => {
  it("examen hoy y mañana", () => {
    expect(examPath(input({ examDays: 0, techniquesToday: ["repaso-expres"] })).days).toMatchObject([{ kind: "examen", tasks: [{ kind: "expres", done: true }] }]);
    expect(examPath(input({ examDays: 1 })).days.map((d) => d.kind)).toEqual(["vispera", "examen"]);
  });
  it("temas sin material se avisan y no entran", () => {
    const p = examPath(input({ topics: [topic("a"), topic("vacio", { cards: 1, questions: 0 })] }));
    expect(p.empty).toEqual(["vacio"]);
    expect(allThemes(p)).not.toContain("vacio");
  });
  it("sin temas no falla", () => expect(examPath(input({ topics: [] }))).toMatchObject({ total: 0, verdict: "completo" }));
  it("un tema con dos tarjetas y una pregunta se puede medir con tres respuestas", () => {
    expect(stateOf(topic("x", { cards: 2, questions: 1, answers: 3, measured: 0.9 }))).toBe("dominado");
    expect(stateOf(topic("x", { answers: 3, measured: 0.9 }))).toBe("sin_datos");
  });
  it("nunca pasa de lo que cabe ni falla, con cualquier combinación", () => {
    for (let examDays = 0; examDays <= 40; examDays++) for (const n of [0, 1, 7, 25]) for (const minutes of [20, 60, 180]) for (const studyDays of [[7], [1, 3, 5], [1, 2, 3, 4, 5, 6, 7]]) {
      const p = examPath(input({ examDays, minutes, studyDays, topics: topics(n), sinceDays: examDays % 9 }));
      expect(p.days).toHaveLength(examDays + 1);
      for (const d of p.days) {
        const t = themes(d.tasks);
        expect(new Set(t).size).toBe(t.length);
        expect(t.length).toBeLessThanOrEqual(4);
      }
      // Todo tema que se puede practicar o entra o se dice que no entra.
      const seen = new Set(allThemes(p));
      expect(seen.size + p.left.length).toBeGreaterThanOrEqual(n);
    }
  });
});

describe("laterWeeks", () => {
  it("agrupa de lunes a domingo sin la víspera ni el examen", () => {
    const w = laterWeeks(examPath(input({ examDays: 20 })).days, 7);
    expect(w.map((x) => [x.from, x.to])).toEqual([[7, 13], [14, 18]]);
    expect(w.map((x) => x.mocks)).toEqual([1, 1]);
  });
});
