import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { MAP_COLUMNS, mapJson, updateMapSchema } from "@/lib/study/boards";

const ROUTE = "/api/maps/[id]";
type Ctx = { params: Promise<{ id: string }> };

/** Cambia título, tema o contenido, o anota la nota de una práctica (score, de 0 a 1). */
export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = updateMapSchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos");
  const { graph, score, ...rest } = parsed.data;
  const patch = { ...rest, ...graph, ...(score === undefined ? {} : { last_score: Math.round(score * 1000) / 1000, practiced_at: new Date().toISOString() }) };
  const { data, error } = await s.supabase.from("concept_maps").update(patch).eq("id", id).select(MAP_COLUMNS).maybeSingle();
  if (error?.code === "42501") return problem(422, "Datos inválidos");
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? Response.json({ map: mapJson(data) }) : notFound();
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase.from("concept_maps").delete().eq("id", id).select("id").maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? new Response(null, { status: 204 }) : notFound();
}
