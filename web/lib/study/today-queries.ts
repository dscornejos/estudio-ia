import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type CourseCounts = { /** Repasos vencidos, sin contar las nuevas. */ reviews: number; /** Nunca vistas. */ fresh: number; cards: number; materials: number };

/** Conteos por curso (RLS), sin traer filas. null si algo falla. */
export async function courseCounts(sb: SupabaseClient, courseIds: string[]): Promise<Map<string, CourseCounts> | null> {
  const now = new Date().toISOString();
  const head = { count: "exact" as const, head: true };
  const rows = await Promise.all(
    courseIds.map(async (id) => {
      const [reviews, fresh, cards, materials] = await Promise.all([
        sb.from("card_schedule").select("study_item_id", head).eq("course_id", id).not("last_reviewed_at", "is", null).lte("due_at", now),
        sb.from("card_schedule").select("study_item_id", head).eq("course_id", id).is("last_reviewed_at", null),
        sb.from("card_schedule").select("study_item_id", head).eq("course_id", id),
        sb.from("uploads").select("id", head).eq("course_id", id).eq("status", "listo"),
      ]);
      if (reviews.error || fresh.error || cards.error || materials.error) return null;
      return [id, { reviews: reviews.count ?? 0, fresh: fresh.count ?? 0, cards: cards.count ?? 0, materials: materials.count ?? 0 }] as const;
    }),
  );
  return rows.every((r) => r !== null) ? new Map(rows as (readonly [string, CourseCounts])[]) : null;
}

const PAGE = 1000; // tope de filas por respuesta de PostgREST
const MAX_PAGES = 5;

/** Repasos de los últimos 90 días, los más nuevos primero (para meta diaria y racha). null si falla. */
export async function recentReviews(sb: SupabaseClient): Promise<{ reviewed_at: string; study_item_id: string }[] | null> {
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const out: { reviewed_at: string; study_item_id: string }[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await sb
      .from("reviews")
      .select("reviewed_at, study_item_id")
      .gte("reviewed_at", since)
      .order("reviewed_at", { ascending: false })
      .range(page * PAGE, (page + 1) * PAGE - 1);
    if (error) return null;
    out.push(...(data ?? []));
    if ((data ?? []).length < PAGE) break;
  }
  return out;
}
