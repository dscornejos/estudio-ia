import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { MAX_CARD_SIDE } from "@/lib/reader/types";

type Ctx = { params: Promise<{ id: string }> };
const side = z.string().trim().min(1).max(MAX_CARD_SIDE);
const bodySchema = z.object({ front: side, back: side }).strict();

/** Crea una flashcard escrita por el estudiante, con el subrayado como cita. No llama al modelo. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", `Escribe la pregunta y la respuesta (hasta ${MAX_CARD_SIDE} caracteres cada una).`);
  const { data, error } = await s.supabase.rpc("save_highlight_card", { p_highlight_id: id, p_front: parsed.data.front, p_back: parsed.data.back });
  if (error) return fromDbError(error, "/api/highlights/[id]/card", s.userId);
  return Response.json({ item_id: data }, { status: 201 });
}
