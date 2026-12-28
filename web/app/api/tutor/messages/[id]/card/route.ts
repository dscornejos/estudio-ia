import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

type Ctx = { params: Promise<{ id: string }> };

/** Guarda la flashcard que propuso el tutor. No llama al modelo; repetirlo devuelve la misma tarjeta. */
export async function POST(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase.rpc("save_tutor_card", { p_message_id: id });
  if (error?.code === "EI409") return problem(409, "No se puede guardar esta tarjeta", "El archivo de su cita ya no existe.");
  if (error) return fromDbError(error, "/api/tutor/messages/[id]/card", s.userId);
  return Response.json({ item_id: data });
}
