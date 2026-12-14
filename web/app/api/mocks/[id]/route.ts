import { ITEM_COLUMNS, itemJson, type ItemDb } from "@/lib/generation/items";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

const ROUTE = "/api/mocks/[id]";
type Ctx = { params: Promise<{ id: string }> };

/**
 * Simulacro con sus preguntas en orden. Sin respuestas ni citas: se ven al corregir el intento
 * (PUT /api/attempts/{id}), para que el simulacro sirva de examen.
 */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data: mock, error } = await s.supabase
    .from("mock_exams")
    .select("id, course_id, title, blueprint, time_limit_min, warnings, created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (!mock) return notFound();
  const { data: qs, error: qErr } = await s.supabase
    .from("mock_questions")
    .select(`position, points, study_items (${ITEM_COLUMNS})`)
    .eq("mock_exam_id", id)
    .order("position");
  if (qErr) return fromDbError(qErr, ROUTE, s.userId);
  // Las preguntas que el estudiante bloqueó no se muestran ni se corrigen (submit_attempt las ignora).
  const questions = (qs ?? []).filter((q) => !(q.study_items as unknown as ItemDb).blocked).map((q) => {
    const item = q.study_items as unknown as ItemDb;
    return { position: q.position, points: Number(q.points), item: itemJson(item, new Map(), { hideAnswer: true }) };
  });
  return Response.json({ ...mock, questions });
}
