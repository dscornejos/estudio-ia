import type { ApiCorrection } from "@/lib/generation/client";
import { checkable, checkAnswer } from "@/lib/math/answer";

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

/**
 * Nota de una pregunta que la base no corrige, comparando la última línea escrita con la respuesta:
 * 1 si equivale, 0 si es otra cosa, null si falta un detalle o no se puede saber (la dice la persona).
 */
export function autoScore(q: Question): 0 | 1 | null {
  if (q.correct !== null || q.item.type === "mcq" || !checkable(q.item.back)) return null;
  const last = (q.answer ?? "").trim().split("\n").at(-1) ?? "";
  if (last === "") return null;
  const { status } = checkAnswer(q.item.back!, last);
  return status === "bien" ? 1 : status === "mal" ? 0 : null;
}
