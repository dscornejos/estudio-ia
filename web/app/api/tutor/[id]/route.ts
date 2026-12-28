import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";
import { threadJson } from "@/lib/tutor/thread-json";

const ROUTE = "/api/tutor/[id]";
type Ctx = { params: Promise<{ id: string }> };

/** Una conversación completa. Mientras el último mensaje esté pendiente, el cliente la vuelve a pedir. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const r = await threadJson(s.supabase, id);
  if (r.error) return fromDbError(r.error, ROUTE, s.userId);
  return r.body ? Response.json(r.body) : notFound();
}

/** Borra la conversación. Las flashcards guardadas desde ella se conservan. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase.from("tutor_threads").delete().eq("id", id).select("id").maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? new Response(null, { status: 204 }) : notFound();
}
