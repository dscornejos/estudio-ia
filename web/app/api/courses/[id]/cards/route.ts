import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { createSchema, filterFrom, PAGE, searchArgs, type CardRow } from "@/lib/study/deck/schemas";
import { courseExists } from "@/lib/study/queries";

const ROUTE = "/api/courses/[id]/cards";
type Ctx = { params: Promise<{ id: string }> };

/** Las flashcards de la materia, filtradas y paginadas, con las etiquetas en uso. */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const f = filterFrom(request.url);
  if (!f.success) return problem(422, "Datos inválidos");
  if (!(await courseExists(s.supabase, id))) return notFound();
  const [found, tags] = await Promise.all([
    s.supabase.rpc("search_cards", searchArgs(id, f.data, PAGE)),
    s.supabase.rpc("card_tags", { p_course_id: id }),
  ]);
  const error = found.error ?? tags.error;
  if (error) return fromDbError(error, ROUTE, s.userId);
  const rows = (found.data ?? []) as CardRow[];
  return Response.json({ cards: rows.map((r) => ({ id: r.id, topic_id: r.topic_id, origin: r.origin, format: r.format, front: r.front, back: r.back, tags: r.tags, edited: r.edited })), total: Number(rows[0]?.total ?? 0), tags: tags.data ?? [] });
}

/** Crea tarjetas escritas a mano o leídas de un mazo en el navegador (hasta 200 por petición). */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = createSchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", "Cada tarjeta necesita anverso (hasta 2000 caracteres) y reverso (hasta 4000).");
  const { data, error } = await s.supabase.rpc("create_cards", { p_course_id: id, p_origin: parsed.data.origin, p_cards: parsed.data.cards });
  if (error?.code === "EI432") return problem(429, "Llegaste al máximo de tarjetas de tu cuenta (20 000, o 10 millones de caracteres)", "Borra las que ya no uses para agregar más.");
  if (error) return fromDbError(error, ROUTE, s.userId);
  const r = (Array.isArray(data) ? data[0] : data) as { created: number; skipped: number };
  return Response.json(r, { status: 201 });
}
