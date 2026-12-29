/**
 * Lo que la app aprende de un estudiante, calculado sin IA a partir de sus respuestas. Funciones puras.
 * Regla común: cada conclusión tiene un mínimo de datos; por debajo se devuelve cuántos faltan, nunca
 * una suposición. Diseño y fórmulas: design_docs/aprendizaje.md.
 */

export type EventKind = "nueva" | "repaso" | "practica" | "simulacro";
export const CAUSES = ["no_sabia", "confundi", "procedimiento", "distraccion"] as const;
export type Cause = (typeof CAUSES)[number];
export const CONFIDENCES = ["seguro", "duda"] as const;
export type Confidence = (typeof CONFIDENCES)[number];
export const BUCKETS = ["madrugada", "manana", "tarde", "noche"] as const;
export type Bucket = (typeof BUCKETS)[number];
export type Difficulty = "basico" | "intermedio" | "avanzado";

/** Una respuesta (vista learner_events). score: 0, 0.5 o 1. */
export type LearnerEvent = {
  course_id: string;
  topic_id: string | null;
  kind: EventKind;
  score: number;
  at: string;
  confidence: Confidence | null;
  cause: Cause | null;
  difficulty: number | null;
};

export type MemoryRow = { topic_id: string | null; reviews: number; recalled: number; factor: number };
export type StrengthRow = { topic_id: string; name: string; strength: number | null; answers: number; measured: number | null; belief: "flojo" | "dominado" | null };

/** Una conclusión, o cuántas respuestas más hacen falta para sacarla. */
export type Finding<T> = { known: true; value: T } | { known: false; missing: number };
const unknown = (missing: number) => ({ known: false as const, missing: Math.max(1, Math.ceil(missing)) });

/** Igual que en la base (personal_factor). */
export const MIN_MEMORY = { course: 15, topic: 10 };
export const MIN_TOPIC_ANSWERS = 4;
/** Igual que en la base (create_bank_mock) y en la generación de práctica. */
export const WEAK_BELOW = 0.7;
export const STRONG_FROM = 0.85;

const MIN_BUCKET = 25;
const MIN_BUCKET_DAYS = 3;
const MIN_CAUSES = 5;
const MIN_CONFIDENCE = 8;
const MIN_LEVEL = 8;
const MIN_FATIGUE = 30;
const MIN_FATIGUE_SESSIONS = 3;
/** Pausa que separa dos sesiones. */
const SESSION_GAP_MS = 25 * 60_000;
/** Exigente a propósito: se comparan varios tramos y se elige el mejor, lo que infla las casualidades. */
const Z = 2.4;
const DAY = 86_400_000;

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
const variance = (v: number[]) => {
  const m = mean(v);
  return v.length > 1 ? v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1) : 0;
};
/** ¿La media de a supera a la de b en al menos `min` y con margen sobre el azar? */
function better(a: number[], b: number[], min: number): boolean {
  const diff = mean(a) - mean(b);
  const se = Math.sqrt(variance(a) / a.length + variance(b) / b.length);
  return diff >= min && diff > Z * se;
}

// Perú no tiene horario de verano: UTC-5 todo el año.
const lima = (at: string) => new Date(Date.parse(at) - 5 * 3_600_000);
export function bucketOf(at: string): Bucket {
  const h = lima(at).getUTCHours();
  return h < 6 ? "madrugada" : h < 12 ? "manana" : h < 18 ? "tarde" : "noche";
}

type Scored = { at: string; ms: number; kind: EventKind; score: number; rel: number };

/**
 * Cada respuesta comparada con lo habitual en su tipo: recordar una tarjeta es más fácil que resolver
 * un problema, y sin esto "de noche" solo diría que de noche hace problemas. La primera vez que se ve
 * una tarjeta no cuenta: ahí todavía no había nada que recordar.
 */
function relative(events: LearnerEvent[]): Scored[] {
  const useful = events.filter((e) => e.kind !== "nueva");
  const base = new Map<EventKind, number>();
  for (const k of ["repaso", "practica", "simulacro"] as const) base.set(k, mean(useful.filter((e) => e.kind === k).map((e) => e.score)));
  return useful.map((e) => ({ at: e.at, ms: Date.parse(e.at), kind: e.kind, score: e.score, rel: e.score - base.get(e.kind)! })).sort((a, b) => a.ms - b.ms);
}

export type TimeOfDay = {
  /** El momento que destaca, o null si rinde parecido a toda hora. */
  best: Bucket | null;
  buckets: { bucket: Bucket; answers: number; accuracy: number }[];
};

/** A qué hora acierta más. Hace falta haber estudiado varios días en dos momentos distintos. */
export function timeOfDay(events: LearnerEvent[]): Finding<TimeOfDay> {
  const rows = relative(events);
  const overall = mean(rows.map((r) => r.score));
  const groups = BUCKETS.map((bucket) => {
    const own = rows.filter((r) => bucketOf(r.at) === bucket);
    return { bucket, own, days: new Set(own.map((r) => lima(r.at).toISOString().slice(0, 10))).size };
  });
  const enough = groups.filter((g) => g.own.length >= MIN_BUCKET && g.days >= MIN_BUCKET_DAYS);
  if (enough.length < 2) {
    const need = groups
      .map((g) => Math.max(0, MIN_BUCKET - g.own.length, g.days < MIN_BUCKET_DAYS ? 1 : 0))
      .sort((a, b) => a - b);
    return unknown(need[0] + need[1]);
  }
  const ranked = [...enough].sort((a, b) => mean(b.own.map((r) => r.rel)) - mean(a.own.map((r) => r.rel)));
  const rest = ranked.slice(1).flatMap((g) => g.own.map((r) => r.rel));
  return {
    known: true,
    value: {
      best: better(ranked[0].own.map((r) => r.rel), rest, 0.08) ? ranked[0].bucket : null,
      buckets: enough.map((g) => ({ bucket: g.bucket, answers: g.own.length, accuracy: Math.min(1, Math.max(0, overall + mean(g.own.map((r) => r.rel)))) })),
    },
  };
}

export type SessionLength = {
  /** Minutos a partir de los cuales falla más; null si aguanta igual hasta el final. */
  dropsAfter: number | null;
  /** Lo que suele durar una sesión, en minutos. */
  typical: number;
  /** Segundos por tarjeta. */
  secondsPerCard: number | null;
};

/** Cuánto aguanta concentrado. Los simulacros no cuentan: todas sus respuestas llevan la misma hora. */
export function sessionLength(events: LearnerEvent[]): Finding<SessionLength> {
  const all = events.filter((e) => e.kind !== "simulacro").map((e) => ({ ms: Date.parse(e.at), kind: e.kind })).sort((a, b) => a.ms - b.ms);
  // Los tramos se miden con todo lo que hizo, incluidas las tarjetas nuevas.
  const starts: number[] = [];
  const lengths: number[] = [];
  const paces: number[] = [];
  for (let i = 0; i < all.length; i++) {
    if (i === 0 || all[i].ms - all[i - 1].ms > SESSION_GAP_MS) {
      starts.push(all[i].ms);
      lengths.push(0);
    } else {
      lengths[lengths.length - 1] = (all[i].ms - starts[starts.length - 1]) / 60_000;
      const gap = (all[i].ms - all[i - 1].ms) / 1000;
      if (all[i].kind !== "practica" && gap >= 2 && gap <= 180) paces.push(gap);
    }
  }
  const long = lengths.filter((l) => l >= 5);
  if (long.length < MIN_FATIGUE_SESSIONS) return unknown(MIN_FATIGUE_SESSIONS - long.length);

  const rows = relative(events).filter((r) => r.kind !== "simulacro");
  let s = 0;
  const placed = rows.map((r) => {
    while (s + 1 < starts.length && starts[s + 1] <= r.ms) s++;
    return { session: s, minute: (r.ms - starts[s]) / 60_000, rel: r.rel };
  });
  let dropsAfter: number | null = null;
  for (const cut of [15, 20, 25, 30, 40, 50, 60]) {
    const after = placed.filter((p) => p.minute >= cut);
    if (after.length < MIN_FATIGUE || new Set(after.map((p) => p.session)).size < MIN_FATIGUE_SESSIONS) break;
    // Se compara dentro de las mismas sesiones largas, no contra los días de repaso corto.
    const ids = new Set(after.map((p) => p.session));
    const before = placed.filter((p) => p.minute < cut && ids.has(p.session));
    if (before.length >= MIN_FATIGUE && better(before.map((p) => p.rel), after.map((p) => p.rel), 0.1)) {
      dropsAfter = cut;
      break;
    }
  }
  return {
    known: true,
    value: { dropsAfter, typical: Math.max(5, Math.round(median(long))), secondsPerCard: paces.length >= 20 ? Math.round(median(paces)) : null },
  };
}

export type Causes = { counts: Record<Cause, number>; total: number; main: Cause | null };

/** Por qué falla, según lo que la propia persona marcó. main: el motivo que destaca. */
export function errorCauses(events: LearnerEvent[]): Finding<Causes> {
  const counts: Record<Cause, number> = { no_sabia: 0, confundi: 0, procedimiento: 0, distraccion: 0 };
  let total = 0;
  for (const e of events) if (e.cause) { counts[e.cause]++; total++; }
  if (total < MIN_CAUSES) return unknown(MIN_CAUSES - total);
  const [first, second] = [...CAUSES].sort((a, b) => counts[b] - counts[a]);
  return { known: true, value: { counts, total, main: counts[first] >= total * 0.4 && counts[first] > counts[second] ? first : null } };
}

export type Calibration = {
  verdict: "confiado" | "inseguro" | "bien";
  /** Aciertos cuando dijo estar seguro y cuando dudó; null sin datos suficientes de ese lado. */
  sure: number | null;
  doubt: number | null;
  sureCount: number;
  doubtCount: number;
};

/** Seguridad frente a acierto. */
export function calibration(events: LearnerEvent[]): Finding<Calibration> {
  const of = (c: Confidence) => events.filter((e) => e.confidence === c).map((e) => e.score);
  const [sure, doubt] = [of("seguro"), of("duda")];
  const s = sure.length >= MIN_CONFIDENCE ? mean(sure) : null;
  const d = doubt.length >= MIN_CONFIDENCE ? mean(doubt) : null;
  // Sin bastantes «estoy seguro» solo se puede afirmar que sabe más de lo que cree.
  if (s === null && (d === null || d < 0.75)) return unknown(MIN_CONFIDENCE - sure.length);
  return {
    known: true,
    value: { verdict: s !== null && s < 0.75 ? "confiado" : d !== null && d >= 0.75 ? "inseguro" : "bien", sure: s, doubt: d, sureCount: sure.length, doubtCount: doubt.length },
  };
}

export type Level = { difficulty: Difficulty; accuracy: number; answers: number };
const LEVELS: Difficulty[] = ["basico", "intermedio", "avanzado"];

/**
 * Dificultad que le conviene ahora: parte de la que viene resolviendo y sube o baja un escalón. Lo que
 * se acierta casi siempre no enseña; lo que se falla casi siempre, tampoco.
 */
export function practiceLevel(events: LearnerEvent[]): Finding<Level> {
  const last = events
    .filter((e) => e.kind === "practica" || e.kind === "simulacro")
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 20);
  if (last.length < MIN_LEVEL) return unknown(MIN_LEVEL - last.length);
  const accuracy = mean(last.map((e) => e.score));
  const current = median(last.map((e) => e.difficulty ?? 2));
  const step = accuracy >= STRONG_FROM ? 1 : accuracy < 0.55 ? -1 : 0;
  return { known: true, value: { difficulty: LEVELS[Math.min(3, Math.max(1, current + step)) - 1], accuracy, answers: last.length } };
}

export type Memory = { reviews: number; recalled: number; factor: number };
/** Qué tan bien retiene en la materia (sin tema) o en un tema, según learner_memory(). */
export function memoryOf(rows: MemoryRow[], topicId: string | null): Finding<Memory> {
  const row = rows.find((r) => r.topic_id === topicId);
  const min = topicId === null ? MIN_MEMORY.course : MIN_MEMORY.topic;
  if (!row || row.reviews < min) return unknown(min - (row?.reviews ?? 0));
  return { known: true, value: { reviews: row.reviews, recalled: row.recalled, factor: row.factor } };
}

export type TopicView = {
  id: string;
  name: string;
  answers: number;
  /** Lo medido, 0-1; null con menos de MIN_TOPIC_ANSWERS. */
  measured: number | null;
  belief: "flojo" | "dominado" | null;
  /** Lo que usa la app: la corrección de la persona manda sobre lo medido. */
  state: "flojo" | "en_camino" | "dominado" | "sin_datos";
  strength: number | null;
  /** Se olvida antes ("rapido") o después ("lento") de lo normal; null si es lo normal o faltan datos. */
  forgets: "rapido" | "lento" | null;
};

export function topicViews(topics: { id: string; name: string }[], strength: StrengthRow[], memory: MemoryRow[]): TopicView[] {
  const by = new Map(strength.map((s) => [s.topic_id, s]));
  const views = topics.map((t): TopicView => {
    const s = by.get(t.id);
    const answers = s?.answers ?? 0;
    const measured = s && answers >= MIN_TOPIC_ANSWERS ? s.measured : null;
    const belief = s?.belief ?? null;
    const m = memoryOf(memory, t.id);
    return {
      id: t.id,
      name: t.name,
      answers,
      measured,
      belief,
      state: belief ?? (measured === null ? "sin_datos" : measured < WEAK_BELOW ? "flojo" : measured >= STRONG_FROM ? "dominado" : "en_camino"),
      strength: belief ? (s?.strength ?? null) : measured,
      // Como personal_factor en la base: la corrección del estudiante anula el ajuste contrario.
      forgets: !m.known ? null : m.value.factor <= 0.85 && belief !== "dominado" ? "rapido" : m.value.factor >= 1.15 && belief !== "flojo" ? "lento" : null,
    };
  });
  return views.sort((a, b) => (a.strength ?? 2) - (b.strength ?? 2) || a.name.localeCompare(b.name, "es"));
}

export type Profile = {
  /** Respuestas que cuentan en esta materia. */
  answers: number;
  topics: TopicView[];
  memory: Finding<Memory>;
  causes: Finding<Causes>;
  calibration: Finding<Calibration>;
  level: Finding<Level>;
  /** Aciertos en tarjetas y en práctica (sin la primera vista); null con menos de 10 de cada una. */
  recallVsApply: { recall: number; apply: number } | null;
  time: Finding<TimeOfDay>;
  session: Finding<SessionLength>;
};

/** events: todo lo del estudiante; los hábitos (hora y duración) miran todas las materias. */
export function buildProfile(courseId: string, input: { events: LearnerEvent[]; topics: { id: string; name: string }[]; strength: StrengthRow[]; memory: MemoryRow[] }): Profile {
  const own = input.events.filter((e) => e.course_id === courseId);
  const recall = own.filter((e) => e.kind === "repaso").map((e) => e.score);
  const apply = own.filter((e) => e.kind === "practica" || e.kind === "simulacro").map((e) => e.score);
  return {
    answers: own.length,
    topics: topicViews(input.topics, input.strength, input.memory),
    memory: memoryOf(input.memory, null),
    causes: errorCauses(own),
    calibration: calibration(own),
    level: practiceLevel(own),
    recallVsApply: recall.length >= 10 && apply.length >= 10 ? { recall: mean(recall), apply: mean(apply) } : null,
    time: timeOfDay(input.events),
    session: sessionLength(input.events),
  };
}

export const MIN_SESSION_CARDS = 10;
/** Tarjetas por sesión: las que eligió, o menos si a partir de cierto minuto empieza a fallar más. */
export function sessionCards(dailyCards: number, session: Finding<SessionLength>): { cards: number; reason: string | null } {
  if (!session.known || session.value.dropsAfter === null || session.value.secondsPerCard === null) return { cards: dailyCards, reason: null };
  const fit = Math.max(MIN_SESSION_CARDS, Math.floor((session.value.dropsAfter * 60) / session.value.secondsPerCard));
  return fit < dailyCards
    ? { cards: fit, reason: `Sesión de ${fit} porque después de ${session.value.dropsAfter} minutos sueles fallar más. Descansa y sigue con otra.` }
    : { cards: dailyCards, reason: null };
}

export type DueRow = { last_reviewed_at?: string | null; study_item_id: string; topic_id: string | null; due_at: string; interval_days: number; ease: number; reps: number };

/**
 * Qué tarjetas entran primero cuando no caben todas: las de más riesgo (atraso respecto a su intervalo,
 * tema flojo, tarjeta difícil). Las que nunca vio completan el cupo: no se pueden olvidar. Luego se alternan los temas, para no resolver por inercia.
 */
export function orderDue<T extends DueRow>(rows: T[], strength: Map<string, number>, limit: number, now = Date.now()): T[] {
  const risk = (r: T) =>
    Math.min(3, (now - Date.parse(r.due_at)) / DAY / Math.max(1, r.interval_days)) + 1.5 * (1 - (r.topic_id ? (strength.get(r.topic_id) ?? 0.7) : 0.7)) + (2.5 - Math.min(2.5, r.ease)) * 0.5;
  const seen = (r: T) => Number(r.reps > 0 || !!r.last_reviewed_at);
  const top = rows.map((r) => ({ r, v: risk(r) })).sort((a, b) => seen(b.r) - seen(a.r) || b.v - a.v || a.r.study_item_id.localeCompare(b.r.study_item_id)).slice(0, limit);
  const byTopic = new Map<string, T[]>();
  for (const { r } of top) byTopic.set(r.topic_id ?? "", [...(byTopic.get(r.topic_id ?? "") ?? []), r]);
  const out: T[] = [];
  let last = "";
  while (out.length < top.length) {
    // El tema con más tarjetas por salir, sin repetir el último si hay otro.
    const next = [...byTopic].filter(([k, v]) => v.length && (k !== last || byTopic.size === 1)).sort((a, b) => b[1].length - a[1].length)[0] ?? [...byTopic].find(([, v]) => v.length)!;
    out.push(next[1].shift()!);
    last = next[0];
    if (next[1].length === 0) byTopic.delete(next[0]);
  }
  return out;
}
