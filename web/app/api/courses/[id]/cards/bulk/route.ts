import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { bulkSchema } from "@/lib/study/deck/schemas";

const ROUTE = "/api/courses/[id]/cards/bulk";
type Ctx = { params: Promise<{ id: string }> };

/** Ocultar, mostrar, borrar, mover de tema o etiquetar varias tarjetas. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bulkSchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos");
  const { ids, action, topic_id, tag } = parsed.data;
  const { data, error } = await s.supabase.rpc("bulk_cards", { p_course_id: id, p_ids: ids, p_action: action, p_topic_id: topic_id ?? null, p_tag: tag ?? null });
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ changed: data });
}
