/** Qué le conviene hacer ahora al estudiante. Reglas puras y explicables, sin IA ni acceso a datos. */
import { MIN_TOPIC_ANSWERS, WEAK_BELOW } from "./learner/profile";

export type SuggestionInput = {
  hasMaterial: boolean;
  hasPlan: boolean;
  hasPastExam: boolean;
  cards: number;
  due: number;
  mocksTaken: number;
  /** Tema más flojo (weakestTopic), si hay. */
  weakest: { name: string; pct: number | null } | null;
  /** Días hasta el examen; null si no hay fecha o ya pasó. */
  daysToExam: number | null;
  /** Lo que falta hoy del camino al examen; null si no hay camino. Manda sobre el simulacro y el tema flojo. */
  path?: Omit<Suggestion, "id">[] | null;
};

export type Suggestion = { id: string; title: string; why: string; tab: string; cta: string };

const EXAM_CLOSE_DAYS = 7;
export const MAX_SUGGESTIONS = 3;

export type TopicStrength = { name: string; answers: number; measured: number | null; belief: "flojo" | "dominado" | null };

/**
 * El tema que más conviene reforzar, con los mismos umbrales que el perfil: hacen falta respuestas
 * suficientes o que la persona lo haya marcado como flojo; lo que marcó como dominado no se señala.
 */
export function weakestTopic(topics: TopicStrength[]): { name: string; pct: number | null } | null {
  const found = topics
    .map((t) => ({ name: t.name, belief: t.belief, value: t.answers >= MIN_TOPIC_ANSWERS ? t.measured : null }))
    .filter((t) => t.belief !== "dominado" && (t.belief === "flojo" || (t.value !== null && t.value < WEAK_BELOW)))
    .sort((a, b) => (a.value ?? 0.3) - (b.value ?? 0.3) || a.name.localeCompare(b.name, "es"))[0];
  return found ? { name: found.name, pct: found.value === null ? null : Math.round(found.value * 100) } : null;
}

export function suggest(i: SuggestionInput): Suggestion[] {
  const material: Suggestion = { id: "material", title: "Sube tu primer material", why: "Todo lo que generamos sale de tus apuntes, libros y exámenes.", tab: "material", cta: "Subir material" };
  const review: Suggestion = {
    id: "repaso",
    title: i.due === 1 ? "Repasa 1 tarjeta pendiente" : `Repasa ${i.due} tarjetas pendientes`,
    why: "Repasar justo cuando estás por olvidar es lo que más fija la memoria.",
    tab: "flashcards",
    cta: "Repasar",
  };
  // Con tarjetas propias o importadas ya se puede repasar; lo que genera la IA sigue necesitando material.
  if (!i.hasMaterial) return i.due > 0 ? [review, material] : [material];
  const out: Suggestion[] = [];
  if (!i.hasPlan) {
    out.push({ id: "plan", title: "Genera tu plan de estudio", why: "Así elegimos la metodología que mejor va con tu materia.", tab: "plan", cta: "Ver plan" });
  }
  const examClose = i.daysToExam !== null && i.daysToExam <= EXAM_CLOSE_DAYS;
  const mock: Suggestion = {
    id: "simulacro",
    title: examClose ? "Haz un simulacro con tiempo" : "Haz tu primer simulacro",
    why: examClose
      ? "Tu examen está cerca: practicar en condiciones reales muestra qué te falta."
      : "Ponerte a prueba pronto ayuda a recordar más y descubre tus puntos débiles.",
    tab: "simulacro",
    cta: "Ir a simulacros",
  };
  if (i.due > 0) {
    out.push(review);
  } else if (i.cards === 0) {
    out.push({ id: "tarjetas", title: "Crea tus primeras flashcards", why: "Recordar sin mirar funciona mejor que releer.", tab: "flashcards", cta: "Crear flashcards" });
  }
  // El camino ya decide qué día van el simulacro y cada tema: aquí no se propone otra cosa.
  if (i.path) out.push(...i.path.map((p, n) => ({ id: `camino-${n}`, ...p })));
  if (examClose && !i.path) out.push(mock);
  if (i.weakest && !i.path) {
    out.push({
      id: "debil",
      title: `Refuerza «${i.weakest.name}»`,
      why: i.weakest.pct === null
        ? "Lo marcaste como flojo. Practicar sin mirar ayuda más que releerlo."
        : `Es tu tema más flojo: aciertas ${i.weakest.pct}%. Practicar sin mirar ayuda más que releerlo.`,
      tab: "ejercicios",
      cta: "Practicar",
    });
  }
  if (!examClose && !i.path && i.mocksTaken === 0 && i.cards > 0) out.push(mock);
  if (!i.hasPastExam) {
    out.push({ id: "examen", title: "Sube un examen pasado", why: "Con él, los simulacros imitan el formato real de tu curso.", tab: "material", cta: "Subir examen" });
  }
  if (out.length === 0) {
    out.push(i.path ? { id: "aldia", title: "Listo por hoy", why: "Ya hiciste lo que tocaba en tu camino al examen.", tab: "plan", cta: "Ver mi camino" } : { id: "aldia", title: "Vas al día", why: "Mezclar ejercicios de varios temas es un buen siguiente paso.", tab: "ejercicios", cta: "Practicar" });
  }
  return out.slice(0, MAX_SUGGESTIONS);
}

/** Días de calendario (hora de Lima) hasta una fecha AAAA-MM-DD; null si no hay fecha o ya pasó. */
export function daysUntil(date: string | null | undefined, now = new Date()): number | null {
  if (!date) return null;
  const today = now.toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(days) && days >= 0 ? days : null;
}

export function examLabel(days: number): string {
  return days === 0 ? "Tu examen es hoy" : days === 1 ? "Tu examen es mañana" : `Faltan ${days} días para tu examen`;
}
