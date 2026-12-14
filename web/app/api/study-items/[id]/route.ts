import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";

const ROUTE = "/api/study-items/[id]";
type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({ blocked: z.boolean() }).strict();

/** Oculta (o recupera) un ítem que al estudiante no le sirve. No se borra: deja de salir en repasos y listas. */
export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", "blocked debe ser true o false.");
  const { data, error } = await s.supabase.from("study_items").update({ blocked: parsed.data.blocked }).eq("id", id).select("id, blocked").maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? Response.json(data) : notFound();
}
