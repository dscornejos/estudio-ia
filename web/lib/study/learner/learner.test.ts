import { describe, expect, it } from "vitest";
import { preferencePrompt, DEFAULT_PREFERENCES } from "../preferences";
import { nextReviewNote } from "../scheduler";
import type { TechniqueCounts } from "../techniques";
import type { TodayAction } from "../today";
import { hintPrompt } from "./hint";
import { bucketOf, buildProfile, calibration, errorCauses, memoryOf, orderDue, practiceLevel, sessionCards, sessionLength, timeOfDay, topicViews, type LearnerEvent, type StrengthRow } from "./profile";
import { recommendTechniques, techniqueGains, weekPlan } from "./recommend";
import { personalizeToday } from "./today";

const ev = (over: Partial<LearnerEvent> = {}): LearnerEvent => ({ course_id: "c", topic_id: "t1", kind: "practica", score: 1, at: "2026-12-20T15:00:00Z", confidence: null, cause: null, difficulty: null, ...over });
const many = (n: number, f: (i: number) => Partial<LearnerEvent>) => Array.from({ length: n }, (_, i) => ev(f(i)));
/** Hora de Lima (UTC-5) de un día de diciembre. */
const lima = (day: number, hour: number, min = 0, sec = 0) => new Date(Date.UTC(2026, 11, day, hour + 5, min, sec)).toISOString();

describe("sin datos suficientes dice cuánto falta, no inventa", () => {
  it("perfil vacío", () => {
    const p = buildProfile("c", { events: [], topics: [{ id: "t1", name: "Uno" }], strength: [], memory: [] });
    for (const f of [p.memory, p.causes, p.calibration, p.level, p.time, p.session]) {
      expect(f.known).toBe(false);
      if (!f.known) expect(f.missing).toBeGreaterThan(0);
    }
    expect(p.recallVsApply).toBeNull();
    expect(p.topics[0]).toMatchObject({ state: "sin_datos", measured: null, strength: null });
  });
  it("cuenta lo que falta", () => {
    expect(errorCauses(many(3, () => ({ score: 0, cause: "confundi" })))).toEqual({ known: false, missing: 2 });
    expect(memoryOf([{ topic_id: null, reviews: 6, recalled: 5, factor: 0.9 }], null)).toEqual({ known: false, missing: 9 });
    expect(practiceLevel(many(7, () => ({})))).toEqual({ known: false, missing: 1 });
  });
});

describe("mejor hora", () => {
  const block = (hour: number, ok: number, kind: LearnerEvent["kind"] = "repaso") =>
    many(40, (i) => ({ kind, at: lima(10 + (i % 4), hour, i), score: i % 10 < ok ? 1 : 0 }));
  it("usa la hora de Lima", () => {
    expect(bucketOf("2026-12-20T02:00:00Z")).toBe("noche");
    expect(bucketOf("2026-12-20T12:00:00Z")).toBe("manana");
  });
  it("señala la que destaca", () => {
    const r = timeOfDay([...block(8, 9), ...block(21, 4)]);
    expect(r).toMatchObject({ known: true, value: { best: "manana" } });
  });
  it("si rinde parecido, no elige ninguna", () => expect(timeOfDay([...block(8, 8), ...block(21, 8)])).toMatchObject({ value: { best: null } }));
  it("no confunde la hora con el tipo de tarea: de noche solo hace problemas, más difíciles", () => {
    expect(timeOfDay([...block(8, 9, "repaso"), ...block(21, 4, "practica")])).toMatchObject({ value: { best: null } });
  });
  it("un solo día en un horario no basta", () => {
    expect(timeOfDay([...block(8, 9), ...many(60, (i) => ({ kind: "repaso", at: lima(12, 21, i), score: 0 }))]).known).toBe(false);
  });
  it("la primera vista de una tarjeta no cuenta", () => expect(timeOfDay([...block(8, 9, "nueva"), ...block(21, 4, "nueva")]).known).toBe(false));
});

describe("cuánto aguanta", () => {
  // Sesiones de 40 min, una tarjeta cada 30 s.
  const sessions = (score: (min: number, i: number) => number) =>
    [10, 11, 12, 13].flatMap((d) => many(80, (i) => ({ kind: "repaso", at: lima(d, 9, Math.floor(i / 2), (i % 2) * 30), score: score(i / 2, i) })));
  it("detecta desde qué minuto falla más y recorta la sesión", () => {
    const r = sessionLength(sessions((min, i) => (min < 20 ? 1 : i % 2)));
    expect(r).toMatchObject({ known: true, value: { secondsPerCard: 30 } });
    if (!r.known) throw new Error();
    expect(r.value.dropsAfter).toBeGreaterThanOrEqual(15);
    expect(r.value.dropsAfter).toBeLessThanOrEqual(20);
    expect(sessionCards(100, r).cards).toBe((r.value.dropsAfter! * 60) / 30);
    expect(sessionCards(20, r)).toEqual({ cards: 20, reason: null });
  });
  it("si no baja, no recorta", () => {
    const r = sessionLength(sessions((_, i) => (i % 5 ? 1 : 0)));
    expect(r).toMatchObject({ value: { dropsAfter: null } });
    expect(sessionCards(50, r).cards).toBe(50);
  });
});

describe("motivos, seguridad y dificultad", () => {
  it("motivo principal solo si destaca", () => {
    expect(errorCauses([...many(6, () => ({ cause: "confundi" })), ...many(2, () => ({ cause: "no_sabia" }))])).toMatchObject({ value: { main: "confundi", total: 8 } });
    expect(errorCauses([...many(3, () => ({ cause: "confundi" })), ...many(3, () => ({ cause: "no_sabia" }))])).toMatchObject({ value: { main: null } });
  });
  it("seguridad frente a acierto", () => {
    const sure = (ok: number) => many(10, (i) => ({ confidence: "seguro", score: i < ok ? 1 : 0 }));
    expect(calibration(sure(5))).toMatchObject({ value: { verdict: "confiado", sure: 0.5, doubt: null } });
    expect(calibration(sure(9))).toMatchObject({ value: { verdict: "bien" } });
    expect(calibration(many(10, () => ({ confidence: "duda" })))).toMatchObject({ value: { verdict: "inseguro" } });
    // Dudas falladas y pocas respuestas «seguro»: no se afirma que sabe lo que sabe.
    expect(calibration([...many(8, () => ({ confidence: "duda", score: 0 })), ...many(7, () => ({ confidence: "seguro", score: 0 }))])).toEqual({ known: false, missing: 1 });
  });
  it("sube o baja un escalón desde lo que viene resolviendo", () => {
    expect(practiceLevel(many(10, () => ({ difficulty: 1 })))).toMatchObject({ value: { difficulty: "intermedio" } });
    expect(practiceLevel(many(10, () => ({ difficulty: 3 })))).toMatchObject({ value: { difficulty: "avanzado" } });
    expect(practiceLevel(many(10, () => ({ score: 0 })))).toMatchObject({ value: { difficulty: "basico" } });
    expect(practiceLevel(many(10, (i) => ({ score: i % 10 < 7 ? 1 : 0 })))).toMatchObject({ value: { difficulty: "intermedio" } });
  });
});

const st = (id: string, measured: number | null, over: Partial<StrengthRow> = {}): StrengthRow => ({ topic_id: id, name: id, strength: measured, measured, answers: 10, belief: null, ...over });

describe("temas", () => {
  const topics = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }];
  it("ordena del más flojo al más firme y deja al final los que no tienen datos", () => {
    const v = topicViews(topics, [st("a", 0.9), st("b", 0.4)], [{ topic_id: "b", reviews: 12, recalled: 6, factor: 0.6 }]);
    expect(v.map((t) => [t.id, t.state, t.forgets])).toEqual([["b", "flojo", "rapido"], ["a", "dominado", null], ["c", "sin_datos", null]]);
  });
  it("la corrección manda sobre lo medido, y lo medido se sigue viendo", () => {
    const [v] = topicViews([topics[0]], [st("a", 0.4, { strength: 0.9, belief: "dominado" })], []);
    expect(v).toMatchObject({ state: "dominado", measured: 0.4, strength: 0.9 });
  });
  it("la corrección anula el ajuste de memoria contrario", () => {
    const fast = [{ topic_id: "a", reviews: 12, recalled: 5, factor: 0.6 }];
    expect(topicViews([topics[0]], [st("a", 0.4, { belief: "dominado" })], fast)[0].forgets).toBeNull();
    expect(topicViews([topics[0]], [st("a", 0.4, { belief: "flojo" })], fast)[0].forgets).toBe("rapido");
  });
});

describe("orderDue", () => {
  const now = Date.parse("2026-12-20T00:00:00Z");
  const row = (id: string, topic: string, late = 1, interval = 10) => ({ study_item_id: id, topic_id: topic, due_at: new Date(now - late * 86_400_000).toISOString(), interval_days: interval, ease: 2.5, last_reviewed_at: interval ? new Date(now - (late + interval) * 86_400_000).toISOString() : null });
  it("si no caben todas, entran las de más riesgo", () => {
    const rows = [row("1", "fuerte"), row("2", "flojo"), row("3", "fuerte", 20), row("4", "fuerte")];
    const r = orderDue(rows, new Map([["fuerte", 1], ["flojo", 0.2]]), 2, now).map((x) => x.study_item_id).sort();
    expect(r).toEqual(["2", "3"]);
  });
  it("alterna temas sin perder ni repetir tarjetas", () => {
    const rows = [..."abcd"].map((x) => row(x, "uno")).concat([..."efg"].map((x) => row(x, "dos")));
    const r = orderDue(rows, new Map(), 10, now);
    expect(new Set(r.map((x) => x.study_item_id)).size).toBe(7);
    expect(r.every((x, i) => i === 0 || x.topic_id !== r[i - 1].topic_id)).toBe(true);
  });
  it("las nunca vistas no desplazan a los repasos vencidos: solo completan el cupo", () => {
    const rows = [row("n1", "flojo", 9, 0), row("n2", "flojo", 9, 0), row("r1", "fuerte", 1), row("r2", "fuerte", 1)];
    expect(orderDue(rows, new Map([["flojo", 0]]), 3, now).filter((x) => x.last_reviewed_at)).toHaveLength(2);
  });
  it("una tarjeta fallada (intervalo 0) entra antes que las nunca vistas", () => {
    const failed = { ...row("f", "t", 0.1, 0), last_reviewed_at: new Date(now - 86_400_000).toISOString() };
    expect(orderDue([row("n1", "t", 9, 0), row("n2", "t", 9, 0), failed], new Map(), 1, now).map((x) => x.study_item_id)).toEqual(["f"]);
  });
  it("un solo tema y cero tarjetas", () => {
    expect(orderDue([row("a", "x"), row("b", "x")], new Map(), 5, now)).toHaveLength(2);
    expect(orderDue([], new Map(), 5, now)).toEqual([]);
  });
});

const counts: TechniqueCounts = { cards: 50, questions: 30, stepped: 10, cases: 5, gaps: 40, topics: 3 };
const profile = (events: LearnerEvent[], strength: StrengthRow[] = [st("t1", 0.4)], memory: Parameters<typeof topicViews>[2] = []) =>
  buildProfile("c", { events, topics: strength.map((s) => ({ id: s.topic_id, name: s.name })), strength, memory });

describe("recommendTechniques", () => {
  it("sin respuestas suficientes no recomienda", () => {
    expect(recommendTechniques({ profile: profile([ev()]), domain: "matematica", counts })).toEqual([]);
  });
  it("si confunde ideas, una técnica que entrene a distinguir, y dice por qué", () => {
    const p = profile([...many(6, () => ({ score: 0, cause: "confundi" })), ...many(6, () => ({}))], [st("t1", 0.9)]);
    const [r] = recommendTechniques({ profile: p, domain: "matematica", counts });
    expect(r.techniqueId).toBe("sesion-mixta");
    expect(r.why).toContain("6 de tus 6 fallos");
  });
  it("si no recuerda, una de recuerdo sobre su tema flojo", () => {
    const p = profile(many(12, (i) => ({ score: i % 2, cause: i % 2 ? null : "no_sabia" })));
    const [r] = recommendTechniques({ profile: p, domain: "derecho_humanidades", counts });
    expect(r).toMatchObject({ techniqueId: "recuerdo-libre", topicId: "t1" });
  });
  it("no ofrece lo que no se puede hacer ni lo que no va con la materia", () => {
    const p = profile(many(12, () => ({ score: 0, cause: "procedimiento" })));
    const ids = recommendTechniques({ profile: p, domain: "matematica", counts: { ...counts, stepped: 0 }, limit: 9 }).map((r) => r.techniqueId);
    expect(ids).not.toContain("ejemplos-guiados");
    expect(ids).not.toContain("caso-por-etapas");
  });
  it("si nada falla, no inventa una necesidad", () => {
    expect(recommendTechniques({ profile: profile(many(20, () => ({})), [st("t1", 0.95)]), domain: "general", counts })).toEqual([]);
  });
  it("una corrección a mano basta para recomendar", () => {
    const r = recommendTechniques({ profile: profile([], [st("t1", null, { strength: 0.3, belief: "flojo", answers: 0 })]), domain: "general", counts });
    expect(r[0].why).toContain("Marcaste");
  });
});

describe("techniqueGains", () => {
  const session = (technique: string, day: number, topic_id = "t1") => ({ technique, topic_id, created_at: lima(day, 12) });
  const around = (day: number, topic: string, before: number, after: number) => [
    ...many(3, (i) => ({ topic_id: topic, at: lima(day - 1, 9 + i), score: before })),
    ...many(3, (i) => ({ topic_id: topic, at: lima(day + 1, 9 + i), score: after })),
  ];
  it("compara solo si hay dos técnicas con tres sesiones cada una", () => {
    const s = [1, 2, 3].flatMap((k) => [session("audio", 10, `a${k}`), session("completar", 10, `b${k}`)]);
    const e = [1, 2, 3].flatMap((k) => [...around(10, `a${k}`, 0.5, 0.5), ...around(10, `b${k}`, 0, 1)]);
    const g = techniqueGains(s, e);
    expect([g.get("audio"), g.get("completar")]).toEqual([0, 1]);
    expect(techniqueGains(s.filter((x) => x.technique === "audio"), e).size).toBe(0);
  });
});

describe("weekPlan", () => {
  const topics = topicViews([{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }], [st("a", 0.2), st("b", 0.6), st("c", 0.95)], []);
  const upcoming = [{ in_days: 0, count: 5 }];
  it("más días al más flojo, sin repetir dos seguidos ni incluir lo dominado", () => {
    const d = weekPlan({ topics, upcoming, recommendations: [], examDays: null });
    const ids = d.map((x) => x.topic?.id);
    expect(ids).toHaveLength(7);
    expect(ids.filter((x) => x === "a").length).toBeGreaterThanOrEqual(ids.filter((x) => x === "b").length);
    expect(ids).not.toContain("c");
    expect(ids.every((x, i) => i === 0 || x !== ids[i - 1])).toBe(true);
    expect(d[0].reviews).toBe(5);
  });
  it("termina en el examen y deja libre la víspera", () => {
    const d = weekPlan({ topics, upcoming, recommendations: [], examDays: 3 });
    expect(d.map((x) => x.exam)).toEqual([null, null, "manana", "hoy"]);
    expect(d[2].topic).toBeNull();
  });
  it("sin datos de temas, solo repasos", () => {
    expect(weekPlan({ topics: [], upcoming, recommendations: [], examDays: null }).every((d) => d.topic === null)).toBe(true);
  });
});

describe("material por tema", () => {
  const p = profile(many(12, () => ({ cause: "confundi", score: 0, topic_id: "t1" })), [st("t1", 0.3)]);
  const none = { cards: 0, questions: 0, stepped: 0, cases: 0, gaps: 0, topics: 0 };
  it("sin material en el tema flojo no manda a una técnica vacía", () => {
    const recs = recommendTechniques({ profile: p, domain: "medicina_salud", counts, byTopic: new Map([["t1", none]]), limit: 9 });
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.every((r) => r.topicId === null)).toBe(true);
    expect(recs.filter((r) => !["sesion-mixta", "repaso-expres"].includes(r.techniqueId)).every((r) => !r.why.includes("«t1»"))).toBe(true);
    expect(recommendTechniques({ profile: p, domain: "medicina_salud", counts, byTopic: new Map([["t1", counts]]) }).some((r) => r.topicId === "t1")).toBe(true);
  });
  it("la semana deja ejercicios si la técnica no tiene con qué en ese tema", () => {
    const rec = { techniqueId: "caso-por-etapas" as const, topicId: "t1", topicName: "t1", why: "" };
    const [d] = weekPlan({ topics: p.topics, upcoming: [], recommendations: [rec], examDays: null, byTopic: new Map([["t1", none]]) });
    expect(d).toMatchObject({ topic: { id: "t1" }, technique: null });
  });
});

describe("personalizeToday", () => {
  const action: TodayAction = { courseId: "c", title: "Repasa 5 tarjetas de Uno", why: "general", href: "/x", cta: "Empezar repaso" };
  const p = profile([], [st("t1", 0.4)], [{ topic_id: "t1", reviews: 12, recalled: 5, factor: 0.6 }]);
  const rec = { techniqueId: "recuerdo-libre" as const, topicId: "t1", topicName: "t1", why: "Porque sí." };
  const base = { cards: 10, courseName: "Uno", profile: p, bestTime: null, now: "noche" as const };
  it("con pendientes mantiene el repaso y agrega qué sigue", () => {
    const r = personalizeToday(action, { ...base, due: 5, recommendations: [rec] });
    expect(r).toMatchObject({ title: action.title, href: "/x", next: { href: "/estudio/c/tecnicas/recuerdo-libre?tema=t1" } });
    expect(r.why).toContain("«t1»");
  });
  it("al día, propone la técnica", () => {
    expect(personalizeToday(action, { ...base, due: 0, recommendations: [rec] })).toMatchObject({ title: "Recuerdo libre de «t1»", cta: "Empezar" });
  });
  it("sin recomendación ni datos, queda igual", () => {
    expect(personalizeToday(action, { ...base, profile: profile([], []), due: 0, recommendations: [] })).toEqual(action);
  });
  it("avisa si es su mejor hora", () => expect(personalizeToday(action, { ...base, due: 5, recommendations: [], bestTime: "noche" }).why).toContain("noche"));
});

describe("textos", () => {
  it("el aviso del próximo repaso explica el cambio", () => {
    expect(nextReviewNote(4, "olvido")).toBe("Próximo repaso en 4 días, antes de lo normal, porque aquí sueles olvidar más rápido.");
    expect(nextReviewNote(4, "normal")).toBe("Próximo repaso en 4 días.");
    expect(nextReviewNote(4, undefined)).toBe("Próximo repaso en 4 días.");
  });
  it("la indicación a la IA son frases fijas y no cambia nada si no hay datos", () => {
    expect(hintPrompt(null)).toBe("");
    expect(hintPrompt({ cause: null, overconfident: false })).toBe("");
    expect(preferencePrompt({ ...DEFAULT_PREFERENCES, hint: { cause: "confundi", overconfident: true } })).toMatch(/confundir conceptos parecidos.*errores comunes/);
    expect(preferencePrompt(DEFAULT_PREFERENCES)).toBe("");
  });
});
