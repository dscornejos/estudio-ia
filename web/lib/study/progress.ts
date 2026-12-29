import { newToday } from "./pace";

/** Cálculo puro del progreso (DU-06): dominio por tema y próximos repasos. Sin acceso a datos. */

/** Una tarjeta es "dominada" cuando su próximo repaso está a 21 días o más. */
export const MASTERED_DAYS = 21;
export const UPCOMING_DAYS = 7;
export const NO_TOPIC = "sin_tema";

export type CardRow = { topic_id: string | null; due_at: string; interval_days: number; reps: number; last_reviewed_at: string | null };
/** Una pregunta de opción múltiple ya corregida en un simulacro. */
export type MockAnswer = { topic_id: string | null; correct: boolean };
export type TopicRef = { id: string; name: string };

export type TopicProgress = {
  topic_id: string | null;
  name: string;
  cards: number;
  mastered: number;
  learning: number;
  new: number;
  due: number;
  /** 0-1: promedio de min(1, intervalo/21) de sus tarjetas; null si no hay tarjetas. */
  card_mastery: number | null;
  mock_questions: number;
  /** 0-1: aciertos de opción múltiple en simulacros; null si no hay. */
  mock_accuracy: number | null;
  /** 0-100: promedio de las señales disponibles; null si no hay ninguna. */
  domain: number | null;
};

export type Progress = {
  topics: TopicProgress[];
  upcoming: { in_days: number; count: number }[];
  /** due: lo de hoy (repasos vencidos y las nuevas que caben). waiting: nuevas que entran otro día. */
  totals: { cards: number; mastered: number; due: number; waiting: number };
};

const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

/** Número de día en Lima (UTC-5 todo el año), para que «mañana» sea mañana y no dentro de 24 horas. */
const limaDay = (ms: number) => Math.floor((ms - 5 * 3_600_000) / 86_400_000);

export function computeProgress(input: { cards: CardRow[]; answers: MockAnswer[]; topics: TopicRef[]; now?: Date; /** Meta diaria y tarjetas ya repasadas hoy. Sin ella, todo lo nuevo cuenta hoy. */ pace?: { daily: number; done: number } }): Progress {
  const now = (input.now ?? new Date()).getTime();
  const names = new Map(input.topics.map((t) => [t.id, t.name]));
  const key = (id: string | null) => (id && names.has(id) ? id : NO_TOPIC);
  type Acc = { cards: number; mastered: number; learning: number; fresh: number; due: number; mastery: number; mq: number; mc: number };
  const acc = new Map<string, Acc>();
  const get = (k: string): Acc => {
    let a = acc.get(k);
    if (!a) acc.set(k, (a = { cards: 0, mastered: 0, learning: 0, fresh: 0, due: 0, mastery: 0, mq: 0, mc: 0 }));
    return a;
  };

  const upcoming = Array.from({ length: UPCOMING_DAYS }, (_, i) => ({ in_days: i, count: 0 }));
  let reviews = 0;
  let fresh = 0;
  let totalMastered = 0;
  for (const c of input.cards) {
    const a = get(key(c.topic_id));
    a.cards++;
    a.mastery += Math.min(1, c.interval_days / MASTERED_DAYS);
    // «Otra vez» devuelve reps a 0: nueva es solo la que nunca se repasó.
    if (!c.last_reviewed_at) a.fresh++;
    else if (c.interval_days >= MASTERED_DAYS) {
      a.mastered++;
      totalMastered++;
    } else a.learning++;
    const dueMs = new Date(c.due_at).getTime();
    if (dueMs <= now) {
      a.due++;
      if (c.last_reviewed_at) reviews++;
    }
    if (!c.last_reviewed_at) {
      fresh++;
      continue;
    }
    const day = Math.max(0, limaDay(dueMs) - limaDay(now));
    if (day < UPCOMING_DAYS) upcoming[day].count++;
  }
  const today = input.pace ? newToday({ ...input.pace, reviews, fresh }) : fresh;
  let waiting = fresh - today;
  upcoming[0].count += today;
  for (const day of upcoming.slice(1)) {
    const enter = newToday({ daily: input.pace?.daily ?? 0, done: 0, reviews: day.count, fresh: waiting });
    day.count += enter;
    waiting -= enter;
  }
  for (const m of input.answers) {
    const a = get(key(m.topic_id));
    a.mq++;
    if (m.correct) a.mc++;
  }

  const topics: TopicProgress[] = [...acc.entries()].map(([k, a]) => {
    const card_mastery = a.cards ? a.mastery / a.cards : null;
    const mock_accuracy = a.mq ? a.mc / a.mq : null;
    const signals = [card_mastery, mock_accuracy].filter((v): v is number => v !== null);
    return {
      topic_id: k === NO_TOPIC ? null : k,
      name: k === NO_TOPIC ? "Sin tema" : (names.get(k) ?? "Sin tema"),
      cards: a.cards,
      mastered: a.mastered,
      learning: a.learning,
      new: a.fresh,
      due: a.due,
      card_mastery: card_mastery === null ? null : round(card_mastery),
      mock_questions: a.mq,
      mock_accuracy: mock_accuracy === null ? null : round(mock_accuracy),
      domain: signals.length ? Math.round((signals.reduce((s, v) => s + v, 0) / signals.length) * 100) : null,
    };
  });
  // Primero lo más débil; los temas sin datos al final.
  topics.sort((x, y) => (x.domain ?? 101) - (y.domain ?? 101) || x.name.localeCompare(y.name, "es"));
  return { topics, upcoming, totals: { cards: input.cards.length, mastered: totalMastered, due: reviews + today, waiting: fresh - today } };
}
