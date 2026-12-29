import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { createMapSchema, MAP_COLUMNS, mapJson } from "@/lib/study/boards";
import { courseExists } from "@/lib/study/queries";

const ROUTE = "/api/courses/[id]/maps";
type Ctx = { params: Promise<{ id: string }> };

/** Mapas conceptuales de la materia, el más nuevo primero. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id) || !(await courseExists(s.supabase, id))) return notFound();
  const { data, error } = await s.supabase.from("concept_maps").select(MAP_COLUMNS).eq("course_id", id).order("created_at", { ascending: false }).limit(500);
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ maps: (data ?? []).map(mapJson) }, { headers: { "cache-control": "no-store" } });
}

/** Crea un mapa {title, topic_id?, graph?: {nodes, links}}. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id) || !(await courseExists(s.supabase, id))) return notFound();
  const parsed = createMapSchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos");
  const { graph, ...m } = parsed.data;
  const { data, error } = await s.supabase.from("concept_maps").insert({ course_id: id, ...m, ...graph }).select(MAP_COLUMNS).single();
  if (error?.code === "42501") return problem(422, "Datos inválidos");
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ map: mapJson(data) }, { status: 201 });
}
