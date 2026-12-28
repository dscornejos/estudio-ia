import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { ITEM_COLUMNS, itemJson, itemNames, type ItemDb } from "@/lib/generation/items";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

const ROUTE = "/api/courses/[id]/items";
type Ctx = { params: Promise<{ id: string }> };

const querySchema = z.object({
  /** practice = todo lo que no es flashcard: problemas, opción múltiple y respuesta abierta. */
  type: z.enum(["flashcard", "exercise", "mcq", "open", "practice"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** Solo los ítems de ese tema. */
  topic_id: z.uuid().optional(),
  /** Cursor: id del último ítem de la página anterior. */
  after: z.uuid().optional(),
  /** Solo lo que creó este trabajo de generación. */
  job_id: z.uuid().optional(),
});

/**
 * Ítems generados de la materia, del más nuevo al más antiguo, paginados con after=<id del último>.
 * Las preguntas de simulacro no salen aquí: se ven en GET /api/mocks/{id}, sin respuesta.
 */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const sp = new URL(request.url).searchParams;
  const parsed = querySchema.safeParse({
    type: sp.get("type") ?? undefined,
    limit: sp.get("limit") ?? undefined,
    topic_id: sp.get("topic_id") ?? undefined,
    after: sp.get("after") ?? undefined,
    job_id: sp.get("job_id") ?? undefined,
  });
  if (!parsed.success) return problem(422, "Datos inválidos");

  const { data: course } = await s.supabase.from("courses").select("id").eq("id", id).maybeSingle();
  if (!course) return notFound();
  let q = s.supabase
    .from("study_items")
    .select(ITEM_COLUMNS)
    .eq("course_id", id)
    .eq("in_mock", false)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(parsed.data.limit);
  if (parsed.data.type === "practice") q = q.neq("type", "flashcard");
  else if (parsed.data.type) q = q.eq("type", parsed.data.type);
  if (parsed.data.topic_id) q = q.eq("topic_id", parsed.data.topic_id);
  if (parsed.data.job_id) q = q.eq("job_id", parsed.data.job_id);
  if (parsed.data.after) {
    // Cursor compuesto (created_at, id): un lote insertado comparte created_at.
    const { data: last } = await s.supabase.from("study_items").select("created_at").eq("id", parsed.data.after).maybeSingle();
    if (!last) return problem(422, "Cursor inválido");
    q = q.or(`created_at.lt.${last.created_at},and(created_at.eq.${last.created_at},id.lt.${parsed.data.after})`);
  }
  const { data, error } = await q;
  if (error) return fromDbError(error, ROUTE, s.userId);
  const rows = (data ?? []) as ItemDb[];
  const names = await itemNames(s.supabase, rows);
  const items = rows.map((r) => ({ ...itemJson(r, names.files), topic: r.topic_id ? (names.topics.get(r.topic_id) ?? null) : null }));
  return Response.json({ items, next: rows.length === parsed.data.limit ? rows[rows.length - 1].id : null });
}
