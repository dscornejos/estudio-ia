import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";

const ROUTE = "/api/study-items/[id]/reviews";
type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({ grade: z.int().min(1).max(4) }).strict();

/**
 * Registra un repaso (1 otra vez, 2 difícil, 3 bien, 4 fácil). La fecha la calcula record_review() en la
 * base; reason dice si se apartó de lo normal: olvido (antes), memoria (después) o examen.
 */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", "grade debe ser un entero de 1 a 4.");
  const { data, error } = await s.supabase.rpc("record_review", { p_item_id: id, p_grade: parsed.data.grade });
  if (error) return fromDbError(error, ROUTE, s.userId);
  const r = (Array.isArray(data) ? data[0] : data) as { due_at: string; interval_days: number; ease: number; reps: number; reason: string } | null;
  if (!r) return problem(500, "Error interno");
  return Response.json({ due_at: r.due_at, interval_days: r.interval_days, ease: Number(r.ease), reps: r.reps, reason: r.reason });
}
