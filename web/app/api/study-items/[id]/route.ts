import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { editSchema } from "@/lib/study/deck/schemas";

const ROUTE = "/api/study-items/[id]";
type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({ blocked: z.boolean() }).strict();

/** Oculta (o recupera) un ítem que al estudiante no le sirve. No se borra: deja de salir en repasos y listas. */
export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const raw = await readJson(request);
  const edit = editSchema.safeParse(raw);
  if (edit.success) {
    const { front, back, topic_id, tags } = edit.data;
    const { error } = await s.supabase.rpc("update_card", { p_item_id: id, p_front: front, p_back: back, p_topic_id: topic_id, p_tags: tags });
    return error ? fromDbError(error, ROUTE, s.userId) : Response.json({ id });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return problem(422, "Datos inválidos", "Revisa el anverso, el reverso y las etiquetas, o envía blocked como true o false.");
  const { data, error } = await s.supabase.from("study_items").update({ blocked: parsed.data.blocked }).eq("id", id).select("id, blocked").maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? Response.json(data) : notFound();
}

/** Borra una flashcard con sus repasos. Los ejercicios y preguntas de simulacro solo se ocultan. */
export async function DELETE(_request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase.from("study_items").delete().eq("id", id).eq("type", "flashcard").select("id").maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? Response.json({ id }) : notFound();
}
