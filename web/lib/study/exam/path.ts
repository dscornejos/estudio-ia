/**
 * El camino hasta un examen: qué tema, simulacro o repaso toca cada día. Función pura y sin IA. No se
 * guarda nada: se arma con cómo estaba todo al empezar el día, así que si hubo atraso lo pendiente ya
 * queda repartido en los días que faltan. Reglas y porqués: design_docs/camino_examen.md.
 */
import { MIN_TOPIC_ANSWERS, STRONG_FROM, WEAK_BELOW } from "../learner/profile";

/** Un tema como estaba al empezar el día (función exam_state de la base). */
export type PathTopic = {
  id: string;
  name: string;
  cards: number;
  questions: number;
  answers: number;
  measured: number | null;
  belief: "flojo" | "dominado" | null;
  /** Días anteriores en que ya se trabajó para este examen. */
  sessions: number;
  /** Ayer se trabajó: hoy mejor otro, si hay. */
  yesterday: boolean;
  /** Hoy ya se trabajó. */
  done: boolean;
};

export type PathInput = {
  /** Días hasta el examen; 0 es hoy. */
  examDays: number;
  /** 1 = lunes … 7 = domingo. */
  weekday: number;
  studyDays: number[];
  minutes: number;
  /** Tarjetas de la meta diaria; 0 si el curso no tiene tarjetas. */
  dailyCards: number;
  topics: PathTopic[];
  /** Preguntas del curso: sin ellas no se propone simulacro. */
  questions: number;
  /** Días desde que se prepara este examen. */
  sinceDays: number;
  /** Días (0 hoy, -1 ayer…) con un simulacro entregado y con cualquier actividad. */
  mockDays: number[];
  activeDays: number[];
  techniquesToday: string[];
};

export type Step = "nuevo" | "flojo" | "practica" | "firme";
export type PathTask =
  | { kind: "tema"; topicId: string; name: string; step: Step; /** Ya se trabajó antes: conviene cambiar de actividad. */ again: boolean; minutes: number; done: boolean }
  | { kind: "simulacro"; late: boolean; minutes: number; done: boolean }
  | { kind: "expres"; minutes: number; done: boolean };

export type PathDay = { inDays: number; weekday: number; kind: "estudio" | "descanso" | "vispera" | "examen"; tasks: PathTask[] };

/** completo: caben todos los temas y sus repasos. una_vez: todos, pero solo una vez. no_alcanza: quedan fuera temas. */
export type Verdict = "completo" | "una_vez" | "no_alcanza";

export type ExamPath = {
  days: PathDay[];
  verdict: Verdict;
  /** Temas que no entran, en el orden del material. */
  left: string[];
  /** Minutos al día con los que mejoraría el resultado; null si ya cabe todo o ni así. */
  suggest: { minutes: number; verdict: Verdict } | null;
  /** Días de estudio seguidos, hasta ayer, sin actividad. */
  missed: number;
  /** Temas ya vistos al empezar el día y temas que se pueden practicar. */
  covered: number;
  total: number;
  /** Temas sin tarjetas ni preguntas suficientes: no pueden entrar en el camino. */
  empty: string[];
};

export const MINUTE_OPTIONS = [20, 30, 45, 60, 90, 120, 180] as const;
const BLOCK = 20;
const MOCK = 40;
const EXPRESS = 10;
const MAX_BLOCKS = 4;
/** Simulacros: dos días antes del examen y uno por semana hacia atrás, hasta cuatro. */
const MOCK_TARGETS = [2, 9, 16, 23];

export const canPractice = (t: Pick<PathTopic, "cards" | "questions">) => t.cards >= 3 || t.questions >= 1;

/** Qué tan firme está: la corrección del estudiante manda, y un tema con poco material no exige más respuestas de las que tiene. */
export function stateOf(t: PathTopic): "flojo" | "en_camino" | "dominado" | "sin_datos" {
  if (t.belief) return t.belief;
  if (t.measured === null || t.answers < Math.min(MIN_TOPIC_ANSWERS, t.cards + t.questions)) return "sin_datos";
  return t.measured < WEAK_BELOW ? "flojo" : t.measured >= STRONG_FROM ? "dominado" : "en_camino";
}

/** Sesiones que le faltan a un tema. Lo flojo siempre pide al menos una más. */
function needed(t: PathTopic): number {
  switch (stateOf(t)) {
    case "sin_datos": return Math.max(0, 2 - t.sessions);
    case "flojo": return Math.max(1, 2 - t.sessions);
    case "en_camino": return t.sessions > 0 ? 0 : 1;
    case "dominado": return 0;
  }
}

const stepOf = (t: PathTopic): Step => {
  const s = stateOf(t);
  return s === "flojo" ? "flojo" : s === "sin_datos" && t.sessions === 0 ? "nuevo" : s === "dominado" ? "firme" : "practica";
};
const strength = (t: PathTopic) => (t.belief === "flojo" ? Math.min(t.measured ?? 0.3, 0.3) : (t.measured ?? 0.5));

/** Día de la semana (1-7) a `n` días de hoy; n puede ser negativo. */
const weekdayAt = (today: number, n: number) => ((((today - 1 + n) % 7) + 7) % 7) + 1;

/** En qué días van los simulacros, y si el de hoy viene atrasado. */
function placeMocks(i: PathInput, study: number[]): { days: Set<number>; late: boolean } {
  const days = new Set<number>();
  if (i.questions < 3 || study.length === 0) return { days, late: false };
  const isStudy = (n: number) => i.studyDays.includes(weekdayAt(i.weekday, n));
  let overdue: number | null = null;
  for (const target of MOCK_TARGETS) {
    const ideal = i.examDays - target;
    const day = Array.from({ length: 7 }, (_, k) => ideal - k).find(isStudy);
    if (day === undefined || day < -i.sinceDays) continue;
    // Hacerlo uno o dos días antes vale igual. El de hoy no cuenta aquí: marca la tarea como hecha.
    if (day >= 0) {
      if (!i.mockDays.some((m) => m >= day - 2 && m < day)) days.add(day);
    } else if (overdue === null) overdue = i.mockDays.some((m) => m >= day - 2 && m < 0) ? 1 : day;
  }
  // Solo se recupera el último que tocaba, y si no hay otro casi encima.
  const first = study[0];
  if (overdue !== null && overdue < 0 && ![...days].some((d) => d <= first + 2)) {
    days.add(first);
    return { days, late: first === 0 };
  }
  return { days, late: false };
}

function build(i: PathInput): ExamPath {
  const usable = i.topics.filter(canPractice);
  const all = Array.from({ length: i.examDays + 1 }, (_, n) => ({ inDays: n, weekday: weekdayAt(i.weekday, n) }));
  // La víspera y el día del examen no llevan temas.
  const before = all.filter((d) => d.inDays <= i.examDays - 2).map((d) => d.inDays);
  const study = before.filter((n) => i.studyDays.includes(weekdayAt(i.weekday, n)));
  const mocks = placeMocks(i, study);
  const cards = i.dailyCards === 0 ? 0 : Math.min(i.dailyCards / 3, i.minutes * 0.4);
  const caps = study.map((n) => {
    const mock = mocks.days.has(n);
    return Math.max(mock ? 0 : 1, Math.min(MAX_BLOCKS, Math.floor((i.minutes - cards - (mock ? MOCK : 0)) / BLOCK)));
  });
  const capacity = caps.reduce((a, b) => a + b, 0);

  // Por vueltas: primero lo que aún no se toca, en el orden del material; después, lo menos trabajado y más
  // flojo. Un tema que cuesta vuelve, pero nunca antes de haber pasado por los demás.
  const pending = usable.filter((t) => needed(t) > 0);
  let first = pending.filter((t) => t.sessions === 0);
  const later = pending
    .flatMap((t) => Array.from({ length: needed(t) }, (_, k) => ({ t, round: t.sessions + k })))
    .filter((q) => q.round > 0)
    .sort((a, b) => a.round - b.round || strength(a.t) - strength(b.t));
  const verdict: Verdict = first.length + later.length <= capacity ? "completo" : first.length <= capacity ? "una_vez" : "no_alcanza";
  let left: string[] = [];
  if (verdict === "no_alcanza") {
    // Entran los que más material tienen: es lo más parecido a cuánto pesan en el curso.
    const kept = new Set([...first].sort((a, b) => b.cards + b.questions - (a.cards + a.questions)).slice(0, capacity).map((t) => t.id));
    left = first.filter((t) => !kept.has(t.id)).map((t) => t.name);
    first = first.filter((t) => kept.has(t.id));
  }
  const queue = [...first.map((t) => ({ t, round: 0 })), ...later].slice(0, capacity);

  // Cuando la cola se acaba, un tema al día para que nada se enfríe: el menos trabajado y más flojo.
  const used = new Map(usable.map((t) => [t.id, t.sessions]));
  const keepWarm = (taken: Set<string>) =>
    usable.filter((t) => !taken.has(t.id)).sort((a, b) => used.get(a.id)! - used.get(b.id)! || strength(a) - strength(b))[0];

  const tasks = new Map<number, PathTask[]>();
  let room = capacity;
  let last = new Set(usable.filter((t) => t.yesterday).map((t) => t.id));
  study.forEach((n, k) => {
    const out: PathTask[] = [];
    if (mocks.days.has(n)) out.push({ kind: "simulacro", late: mocks.late && n === 0, minutes: MOCK, done: n === 0 && i.mockDays.includes(0) });
    room -= caps[k];
    // Se reparte parejo, sin dejar para el final más de lo que cabe.
    const take = Math.min(caps[k], Math.max(Math.ceil(queue.length / (study.length - k)), queue.length - room));
    const today = new Set<string>();
    const add = (t: PathTopic, step: Step, again: boolean) => {
      out.push({ kind: "tema", topicId: t.id, name: t.name, step, again, minutes: BLOCK, done: n === 0 && t.done });
      today.add(t.id);
      used.set(t.id, used.get(t.id)! + 1);
    };
    for (let b = 0; b < take; b++) {
      // Ni dos veces el mismo día ni dos días seguidos, si hay otro.
      let at = queue.findIndex((q) => !today.has(q.t.id) && !last.has(q.t.id));
      if (at < 0) at = queue.findIndex((q) => !today.has(q.t.id));
      if (at < 0) break;
      const [{ t, round }] = queue.splice(at, 1);
      add(t, round > 0 && stepOf(t) === "nuevo" ? "practica" : stepOf(t), round > 0);
    }
    if (today.size === 0 && out.length === 0) {
      const t = keepWarm(last) ?? keepWarm(new Set());
      if (t) add(t, stateOf(t) === "flojo" ? "flojo" : stateOf(t) === "dominado" ? "firme" : "practica", true);
    }
    last = today;
    tasks.set(n, out);
  });

  const express: PathTask[] = usable.some((t) => t.cards >= 3) ? [{ kind: "expres", minutes: EXPRESS, done: false }] : [];
  const days = all.map(({ inDays, weekday }): PathDay => {
    if (inDays >= i.examDays - 1) {
      return { inDays, weekday, kind: inDays === i.examDays ? "examen" : "vispera", tasks: express.map((t) => ({ ...t, done: inDays === 0 && i.techniquesToday.includes("repaso-expres") })) };
    }
    const own = tasks.get(inDays);
    return { inDays, weekday, kind: own ? "estudio" : "descanso", tasks: own ?? [] };
  });

  let missed = 0;
  for (let n = 1; n <= Math.min(14, i.sinceDays); n++) {
    if (i.activeDays.includes(-n)) break;
    if (i.studyDays.includes(weekdayAt(i.weekday, -n))) missed++;
  }
  return {
    days,
    verdict,
    left,
    suggest: null,
    missed,
    covered: usable.filter((t) => t.sessions > 0 || stateOf(t) !== "sin_datos").length,
    total: usable.length,
    empty: i.topics.filter((t) => !canPractice(t)).map((t) => t.name),
  };
}

const RANK: Record<Verdict, number> = { no_alcanza: 0, una_vez: 1, completo: 2 };

export function examPath(input: PathInput): ExamPath {
  const path = build(input);
  if (path.verdict === "completo") return path;
  const better = MINUTE_OPTIONS.filter((m) => m > input.minutes).map((minutes) => ({ minutes, verdict: build({ ...input, minutes }).verdict }));
  return { ...path, suggest: better.find((b) => RANK[b.verdict] > RANK[path.verdict]) ?? null };
}

export type PathWeek = { from: number; to: number; topics: string[]; mocks: number };

/** Lo que viene después de los días que se muestran uno a uno, por semanas de lunes a domingo. */
export function laterWeeks(days: PathDay[], after: number): PathWeek[] {
  const weeks: PathWeek[] = [];
  for (const d of days) {
    if (d.inDays < after || d.kind === "examen" || d.kind === "vispera") continue;
    let w = weeks.at(-1);
    if (!w || d.weekday === 1) weeks.push((w = { from: d.inDays, to: d.inDays, topics: [], mocks: 0 }));
    w.to = d.inDays;
    for (const t of d.tasks) {
      if (t.kind === "simulacro") w.mocks++;
      else if (t.kind === "tema" && !w.topics.includes(t.name)) w.topics.push(t.name);
    }
  }
  return weeks;
}
