import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";
import { kickTutor } from "@/lib/tutor/inline";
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
  if (!r.body) return notFound();
  // Sin worker aparte, consultar también retoma lo que quedó en la cola.
  if (r.body.messages.some((m) => m.status === "pendiente" || m.status === "en_curso")) kickTutor();
  return Response.json(r.body);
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
