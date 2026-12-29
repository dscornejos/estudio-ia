import { problem } from "@/lib/http/problem";
import { createAdminClient, DIAGRAM_BUCKET, MATERIAL_BUCKET, STAGING_BUCKET } from "@/lib/material/admin";
import { COURSE_COLUMNS, fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { fieldErrors, updateCourseSchema } from "@/lib/material/schemas";

const ROUTE = "/api/courses/[id]";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase.from("courses").select(COURSE_COLUMNS).eq("id", id).maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? Response.json({ course: data }) : notFound();
}

export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = updateCourseSchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", fieldErrors(parsed.error));
  const { data, error } = await s.supabase.from("courses").update(parsed.data).eq("id", id).select(COURSE_COLUMNS).maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? Response.json({ course: data }) : notFound();
}

/** Borra la materia y todo su material: objetos del almacenamiento y, en cascada, filas (REQ-016). */
export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data: course } = await s.supabase.from("courses").select("id").eq("id", id).maybeSingle();
  if (!course) return notFound();
  const [{ data: uploads, error: upError }, { data: diagrams, error: diError }] = await Promise.all([
    s.supabase.from("uploads").select("object_key").eq("course_id", id),
    s.supabase.from("diagrams").select("object_key").eq("course_id", id),
  ]);
  const error = upError ?? diError;
  if (error) return fromDbError(error, ROUTE, s.userId);
  const keys = (uploads ?? []).map((u) => u.object_key as string);
  const admin = createAdminClient();
  if (keys.length) {
    for (const bucket of [MATERIAL_BUCKET, STAGING_BUCKET]) {
      const { error: rmError } = await admin.storage.from(bucket).remove(keys);
      if (rmError) return problem(503, "No se pudo borrar el material", "Inténtalo de nuevo en unos minutos.");
    }
  }
  if (diagrams?.length) {
    const { error: rmError } = await admin.storage.from(DIAGRAM_BUCKET).remove(diagrams.map((d) => d.object_key as string));
    if (rmError) return problem(503, "No se pudo borrar el material", "Inténtalo de nuevo en unos minutos.");
  }
  // Sin delete directo para el estudiante: borra la clave de servicio, ya comprobado el dueño.
  const { error: delError } = await admin.from("courses").delete().eq("id", id).eq("owner_id", s.userId);
  if (delError) return fromDbError(delError, ROUTE, s.userId);
  return new Response(null, { status: 204 });
}
