/** Qué le conviene hacer ahora al estudiante. Reglas puras y explicables, sin IA ni acceso a datos. */

export type SuggestionInput = {
  hasMaterial: boolean;
  hasPlan: boolean;
  hasPastExam: boolean;
  cards: number;
  due: number;
  mocksTaken: number;
  /** Tema con nombre y menor dominio, si hay. */
  weakest: { name: string; domain: number } | null;
  /** Días hasta el examen; null si no hay fecha o ya pasó. */
  daysToExam: number | null;
};

export type Suggestion = { id: string; title: string; why: string; tab: string; cta: string };

const WEAK_BELOW = 60;
const EXAM_CLOSE_DAYS = 7;
export const MAX_SUGGESTIONS = 3;

export function suggest(i: SuggestionInput): Suggestion[] {
  if (!i.hasMaterial) {
    return [{ id: "material", title: "Sube tu primer material", why: "Todo lo que generamos sale de tus apuntes, libros y exámenes.", tab: "material", cta: "Subir material" }];
  }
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
    out.push({
      id: "repaso",
      title: i.due === 1 ? "Repasa 1 tarjeta pendiente" : `Repasa ${i.due} tarjetas pendientes`,
      why: "Repasar justo cuando estás por olvidar es lo que más fija la memoria.",
      tab: "flashcards",
      cta: "Repasar",
    });
  } else if (i.cards === 0) {
    out.push({ id: "tarjetas", title: "Crea tus primeras flashcards", why: "Recordar sin mirar funciona mejor que releer.", tab: "flashcards", cta: "Crear flashcards" });
  }
  if (examClose) out.push(mock);
  if (i.weakest && i.weakest.domain < WEAK_BELOW) {
    out.push({
      id: "debil",
      title: `Refuerza «${i.weakest.name}»`,
      why: `Es tu tema más flojo (${i.weakest.domain}% de dominio). Resolver ejercicios lo sube más que releerlo.`,
      tab: "ejercicios",
      cta: "Practicar",
    });
  }
  if (!examClose && i.mocksTaken === 0 && i.cards > 0) out.push(mock);
  if (!i.hasPastExam) {
    out.push({ id: "examen", title: "Sube un examen pasado", why: "Con él, los simulacros imitan el formato real de tu curso.", tab: "material", cta: "Subir examen" });
  }
  if (out.length === 0) {
    out.push({ id: "aldia", title: "Vas al día", why: "Mezclar ejercicios de varios temas es un buen siguiente paso.", tab: "ejercicios", cta: "Practicar" });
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
