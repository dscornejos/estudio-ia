import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";
import { courseExists, dueCards } from "@/lib/study/queries";

const ROUTE = "/api/courses/[id]/reviews/due";
type Ctx = { params: Promise<{ id: string }> };

/** Tarjetas para repasar hoy (due_at ≤ ahora), las más atrasadas primero. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  if (!(await courseExists(s.supabase, id))) return notFound();
  const r = await dueCards(s.supabase, id);
  if ("error" in r) return fromDbError(r.error, ROUTE, s.userId);
  return Response.json({ cards: r.cards, total: r.total });
}
