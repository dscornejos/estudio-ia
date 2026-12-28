import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ITEM_COLUMNS, itemJson, itemNames, type ItemDb } from "./items";

export type AttemptDb = {
  id: string;
  mock_exam_id: string;
  answers: Record<string, string>;
  grading: Record<string, { correct: boolean | null; points: number | null; self?: number }> | null;
  score: number | string | null;
  max_score: number | string | null;
  started_at: string;
  submitted_at: string | null;
  late: boolean;
};

export const ATTEMPT_COLUMNS = "id, mock_exam_id, answers, grading, score, max_score, started_at, submitted_at, late";

/**
 * Corrección de un intento ya enviado: por pregunta, la respuesta dada, si fue correcta
 * (null = se autoevalúa), la respuesta modelo, los pasos y la cita con archivo y página.
 */
export async function correctionJson(supabase: SupabaseClient, a: AttemptDb) {
  const { data: qs, error } = await supabase
    .from("mock_questions")
    .select(`position, points, study_items (${ITEM_COLUMNS})`)
    .eq("mock_exam_id", a.mock_exam_id)
    .order("position");
  if (error) return { error };
  const rows = (qs ?? []).filter((q) => !(q.study_items as unknown as ItemDb).blocked).map((q) => ({ position: q.position, points: Number(q.points), item: q.study_items as unknown as ItemDb }));
  const names = await itemNames(supabase, rows.map((r) => r.item));
  const grading = a.grading ?? {};
  return {
    error: null,
    body: {
      id: a.id,
      mock_exam_id: a.mock_exam_id,
      started_at: a.started_at,
      submitted_at: a.submitted_at,
      late: a.late,
      score: a.score === null ? null : Number(a.score),
      max_score: a.max_score === null ? null : Number(a.max_score),
      questions: rows.map((r) => ({
        position: r.position,
        points: r.points,
        answer: a.answers[r.item.id] ?? null,
        correct: grading[r.item.id]?.correct ?? null,
        /** Autoevaluación de una abierta: 0, 0.5 o 1; null si falta. */
        self: grading[r.item.id]?.self ?? null,
        topic: r.item.topic_id ? (names.topics.get(r.item.topic_id) ?? null) : null,
        item: itemJson(r.item, names.files),
      })),
    },
  };
}
