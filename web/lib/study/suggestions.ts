/** Sugerencias de estudio para hoy, a partir del progreso. Puro: sin acceso a datos ni a la IA. */
import type { Progress } from "./progress";

export type Suggestion = { id: string; title: string; text: string; section: "flashcards" | "simulacro" | "ejercicios" | "material" | "plan"; tone: "urgent" | "info" | "good" };

const WEAK_BELOW = 50;

export function suggest(p: Progress, ctx: { mocks: number }): Suggestion[] {
  const out: Suggestion[] = [];
  if (p.totals.cards === 0) {
    out.push({ id: "generar", title: "Crea tus primeras tarjetas", text: "Genera flashcards de tu material para empezar a repasar con repetición espaciada.", section: "flashcards", tone: "urgent" });
    return out;
  }
  if (p.totals.due > 0) {
    const mins = Math.max(1, Math.round(p.totals.due * 0.5));
    out.push({ id: "repasar", title: `Repasa tus ${p.totals.due} tarjetas de hoy`, text: `Unos ${mins} min. Repasar a tiempo es lo que más fija lo aprendido.`, section: "flashcards", tone: "urgent" });
  }
  const weak = p.topics.filter((t) => t.domain !== null && t.domain < WEAK_BELOW && t.cards > 0).slice(0, 2);
  for (const t of weak) {
    out.push({ id: `debil-${t.topic_id ?? "sin"}`, title: `Refuerza «${t.name}»`, text: `Tu dominio es ${t.domain}%. Practica con ejercicios de este tema antes de avanzar.`, section: "ejercicios", tone: "info" });
  }
  const fresh = p.topics.reduce((n, t) => n + t.new, 0);
  if (fresh > 0 && p.totals.due === 0) {
    out.push({ id: "nuevas", title: `Tienes ${fresh} tarjetas nuevas`, text: "Empieza a verlas hoy: la primera pasada es la que más cuesta.", section: "flashcards", tone: "info" });
  }
  if (ctx.mocks === 0 && p.totals.cards >= 10) {
    out.push({ id: "simulacro", title: "Pon a prueba lo que sabes", text: "Hacer un simulacro te muestra qué temas fallan realmente, no solo cuáles te parecen difíciles.", section: "simulacro", tone: "info" });
  }
  if (out.length === 0) {
    out.push({ id: "al-dia", title: "Vas al día 🌅", text: "No tienes repasos pendientes. Sube más material o prueba un simulacro para seguir avanzando.", section: "material", tone: "good" });
  }
  return out;
}
