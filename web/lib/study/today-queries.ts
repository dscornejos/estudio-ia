import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReviewDay } from "./today";

export type CourseCounts = { /** Repasos vencidos, sin contar las nuevas. */ reviews: number; /** Nunca vistas. */ fresh: number; cards: number; materials: number };

/** Conteos de todos los cursos propios (RLS), en una consulta. null si falla. */
export async function courseCounts(sb: SupabaseClient): Promise<Map<string, CourseCounts> | null> {
  const { data, error } = await sb.rpc("course_counts");
  if (error) return null;
  const rows = (data ?? []) as (CourseCounts & { course_id: string })[];
  return new Map(rows.map(({ course_id, reviews, fresh, cards, materials }) => [course_id, { reviews, fresh, cards, materials }]));
}

/** Tarjetas repasadas por día en los últimos 90 días (para meta diaria y racha). null si falla. */
export async function reviewDays(sb: SupabaseClient): Promise<ReviewDay[] | null> {
  const { data, error } = await sb.rpc("review_days");
  return error ? null : ((data ?? []) as ReviewDay[]);
}
