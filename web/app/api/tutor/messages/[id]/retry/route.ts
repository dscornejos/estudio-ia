import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";
import { kickTutor } from "@/lib/tutor/inline";

type Ctx = { params: Promise<{ id: string }> };

/** Vuelve a pedir la última respuesta si falló. */
export async function POST(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase.rpc("retry_tutor_message", { p_message_id: id });
  if (error?.code === "EI409") return problem(409, "Este mensaje ya no se puede reintentar", "Escribe tu pregunta de nuevo.");
  if (error?.code === "EI423") return problem(409, "Ya tienes varias respuestas en camino", "Espera a que llegue alguna para reintentar esta.");
  if (error) return fromDbError(error, "/api/tutor/messages/[id]/retry", s.userId);
  kickTutor();
  return Response.json({ thread_id: data, message_id: id }, { status: 202 });
}
