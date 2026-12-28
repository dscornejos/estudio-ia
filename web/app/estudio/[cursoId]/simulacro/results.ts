import type { ApiCorrection } from "@/lib/generation/client";

type Question = ApiCorrection["questions"][number];

/** 0-1, o null si es abierta y aún no se autoevaluó. */
export const questionScore = (q: Question): number | null => (q.correct !== null ? (q.correct ? 1 : 0) : q.self);

export type TopicResult = { name: string; score: number; graded: number; pct: number };

/** Aciertos por tema, del más flojo al más fuerte. Lo que falta autoevaluar no cuenta todavía. */
export function byTopic(questions: Question[]): TopicResult[] {
  const acc = new Map<string, { score: number; graded: number }>();
  for (const q of questions) {
    const s = questionScore(q);
    if (s === null) continue;
    const name = q.topic ?? "Sin tema";
    const a = acc.get(name) ?? { score: 0, graded: 0 };
    acc.set(name, { score: a.score + s, graded: a.graded + 1 });
  }
  return [...acc]
    .map(([name, a]) => ({ name, ...a, pct: Math.round((a.score / a.graded) * 100) }))
    .sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name, "es"));
}

/** Nota con lo corregido y lo autoevaluado; pending = abiertas sin autoevaluar. */
export function totals(questions: Question[]): { score: number; max: number; pct: number | null; pending: number } {
  let score = 0;
  let max = 0;
  let pending = 0;
  for (const q of questions) {
    const s = questionScore(q);
    if (s === null) pending++;
    else {
      score += s * q.points;
      max += q.points;
    }
  }
  return { score, max, pct: max > 0 ? Math.round((score / max) * 100) : null, pending };
}
