import { describe, expect, it } from "vitest";
import { cardWeakness, exampleRounds, hiddenSteps, matchesAnswer, nextLevel, orderCases, planExamples, planExpress, planMixed, stepsScore, topicChoices } from "./session-plan";
import type { TechniqueItem } from "./technique-material";

let n = 0;
const item = (over: Partial<TechniqueItem> = {}): TechniqueItem => ({
  id: `i${++n}`, type: "exercise", format: "problema", front: "f", back: "b", options: [], solution_steps: ["1", "2", "3"], option_notes: [], difficulty: null,
  blocked: false, source: null, topic_id: "a", topic: "A", schedule: null, answered: false, error_due: false, ...over,
});
const cardItem = (s: Partial<NonNullable<TechniqueItem["schedule"]>> = {}) =>
  item({ type: "flashcard", solution_steps: [], schedule: { due: false, interval_days: 5, ease: 2.5, last_grade: 3, ...s } });
const many = (k: number, over: Partial<TechniqueItem>) => Array.from({ length: k }, () => item(over));
const topics = [{ id: "a", name: "A", strength: 0.9 }, { id: "b", name: "B", strength: 0.2 }, { id: "c", name: "C", strength: null }];
/** Aleatorio repetible. */
const seeded = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe("casos", () => {
  const front = "Varón de 60 años con dolor torácico. Tiene diabetes. ¿Qué harías primero?";
  const mcq = { type: "mcq", format: "caso_clinico", options: ["x", "b"], front };
  it("pone primero los del cuaderno de errores y descarta lo que no es un caso", () => {
    const failed = item({ ...mcq, error_due: true });
    const r = orderCases([item(mcq), item(), failed], seeded());
    expect(r).toHaveLength(2);
    expect(r[0]).toBe(failed);
  });
  it("lo nunca respondido va antes que lo ya respondido, y después de los errores", () => {
    const done = item({ ...mcq, answered: true });
    const fresh = item(mcq);
    const failed = item({ ...mcq, answered: true, error_due: true });
    for (const seed of [1, 7, 42]) expect(orderCases([done, fresh, failed], seeded(seed))).toEqual([failed, fresh, done]);
  });
  it("solo reconoce coincidencias claras", () => {
    expect(matchesAnswer("neumonía", "Neumonía adquirida en la comunidad")).toBe(true);
    expect(matchesAnswer("Infarto agudo de miocardio", "infarto de miocardio")).toBe(true);
    expect(matchesAnswer("infarto cerebral", "Infarto de miocardio")).toBe(false);
    expect(matchesAnswer("aguda", "Pancreatitis aguda")).toBe(false);
    expect(matchesAnswer("TEP", "Tromboembolismo pulmonar")).toBe(false);
    expect(matchesAnswer("no neumonía", "Neumonía")).toBe(false);
    expect(matchesAnswer("", "Neumonía")).toBe(false);
  });
});

describe("ejemplos que se borran", () => {
  it("elige un solo tema, el flojo si le alcanzan los problemas, y sube la dificultad", () => {
    const r = planExamples([...many(4, { topic_id: "a" }), item({ topic_id: "b", difficulty: 3 }), item({ topic_id: "b", difficulty: 1 }), item({ topic_id: "b" })], topics, undefined, seeded());
    expect(r.map((i) => i.topic_id)).toEqual(["b", "b", "b"]);
    expect(r.map((i) => i.difficulty)).toEqual([1, null, 3]);
  });
  it("no repite los ya hechos mientras queden otros", () => {
    const [x, y] = many(2, {});
    expect(planExamples([x, y], topics, new Set([x.id]))).toEqual([y]);
    expect(planExamples([x], topics, new Set([x.id]))).toEqual([x]);
    expect(planExamples([cardItem()], topics)).toEqual([]);
  });
  it("va de todo resuelto a nada resuelto", () => {
    expect([0, 1, 2, 3].map((l) => hiddenSteps(3, l, 4))).toEqual([0, 1, 2, 3]);
    expect([0, 1, 2, 3, 4].map((l) => hiddenSteps(6, l, 5))).toEqual([0, 2, 3, 5, 6]);
    expect(exampleRounds([item()])).toBe(4);
    expect(exampleRounds(many(5, {}))).toBe(5);
    expect(exampleRounds([])).toBe(0);
  });
  it("con dos fallos seguidos no borra más", () => {
    expect(nextLevel(1, [true, false])).toBe(2);
    expect(nextLevel(2, [false, false])).toBe(2);
    expect(nextLevel(2, [false, true, false])).toBe(3);
    expect(nextLevel(0, [])).toBe(1);
    expect([stepsScore([true, true]), stepsScore([true, false]), stepsScore([false])]).toEqual([1, 0.5, 0]);
  });
});

describe("sesión mixta", () => {
  it("alterna temas y da más a los flojos", () => {
    const r = planMixed([...many(20, { topic_id: "a" }), ...many(20, { topic_id: "b" }), ...many(20, { topic_id: "c" }), cardItem()], topics, 10, seeded());
    expect(r).toHaveLength(10);
    expect(new Set(r.map((i) => i.id)).size).toBe(10);
    r.slice(1).forEach((x, i) => expect(x.topic_id).not.toBe(r[i].topic_id));
    const count = (t: string) => r.filter((i) => i.topic_id === t).length;
    expect(count("b")).toBeGreaterThan(count("a"));
  });
  it("completa con otro tema si uno no alcanza, y necesita dos temas", () => {
    expect(planMixed([...many(9, { topic_id: "a" }), ...many(1, { topic_id: "b" })], topics, 10, seeded())).toHaveLength(10);
    expect(planMixed(many(9, { topic_id: "a" }), topics)).toEqual([]);
    expect(planMixed([], topics)).toEqual([]);
  });
  it("las opciones de tema incluyen el correcto sin repetir", () => {
    const s = [item(), item({ topic: "B" }), item({ topic: "B" }), item({ topic: null })];
    expect(topicChoices(s[0], s)).toEqual(["A", "B"]);
    expect(topicChoices(s[3], s)).toEqual([]);
  });
});

describe("repaso exprés", () => {
  it("prioriza lo flojo y limita las nuevas a un tercio", () => {
    expect(cardWeakness(cardItem({ last_grade: 1, interval_days: 1 }))).toBeGreaterThan(cardWeakness(cardItem({ interval_days: 30 })));
    const weak = Array.from({ length: 3 }, () => cardItem({ last_grade: 1, interval_days: 1 }));
    const firm = Array.from({ length: 30 }, () => cardItem({ interval_days: 60 }));
    const fresh = Array.from({ length: 30 }, () => cardItem({ last_grade: null, interval_days: 0 }));
    const r = planExpress([...fresh, ...firm, ...weak], 5, seeded());
    expect(r).toHaveLength(12);
    for (const w of weak) expect(r).toContain(w);
    expect(r.filter((i) => i.schedule?.last_grade === null).length).toBeLessThanOrEqual(4);
  });
  it("incluye errores pendientes sin comerse la sesión, y los largos solo si caben", () => {
    const errors = many(20, { type: "mcq", error_due: true });
    const cards = Array.from({ length: 40 }, () => cardItem());
    const r = planExpress([...errors, ...cards, ...many(3, { error_due: true })], 5, seeded());
    expect(r.filter((i) => i.type === "mcq").length).toBe(1);
    expect(r.some((i) => i.type === "exercise")).toBe(false);
    expect(planExpress([...cards, item({ error_due: true })], 10, seeded()).some((i) => i.type === "exercise")).toBe(true);
  });
  it("si todo es nuevo, igual arma la sesión; sin material, nada", () => {
    expect(planExpress(Array.from({ length: 5 }, () => cardItem({ last_grade: null })), 5)).toHaveLength(5);
    expect(planExpress([], 10)).toEqual([]);
  });
});
