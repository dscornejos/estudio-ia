import { problem } from "@/lib/http/problem";
import { createAdminClient, DIAGRAM_BUCKET } from "@/lib/material/admin";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { DIAGRAM_COLUMNS, diagramJson, updateDiagramSchema } from "@/lib/study/boards";

const ROUTE = "/api/diagrams/[id]";
type Ctx = { params: Promise<{ id: string }> };

/** Cambia título, tema o recuadros, o anota cómo salió una práctica (results). */
export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = updateDiagramSchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos");
  const { results, ...changes } = parsed.data;
  const patch: Record<string, unknown> = changes;
  if (results) {
    const { data, error } = await s.supabase.from("diagrams").select(DIAGRAM_COLUMNS).eq("id", id).maybeSingle();
    if (error) return fromDbError(error, ROUTE, s.userId);
    if (!data) return notFound();
    const cur = diagramJson(data);
    const ids = new Set((changes.regions ?? cur.regions).map((r) => r.id));
    const at = new Date().toISOString();
    const fresh = Object.entries(results).map(([k, score]) => [k, { score, at }] as const);
    // El avance de un recuadro borrado se quita aquí y no al borrarlo: así «Deshacer» lo recupera.
    patch.progress = Object.fromEntries([...Object.entries(cur.progress), ...fresh].filter(([k]) => ids.has(k)));
    patch.practiced_at = at;
  }
  const { data, error } = await s.supabase.from("diagrams").update(patch).eq("id", id).select(DIAGRAM_COLUMNS).maybeSingle();
  // 42501: el tema no es de esta materia o de esta cuenta.
  if (error?.code === "42501") return problem(422, "Datos inválidos");
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? Response.json({ diagram: diagramJson(data) }) : notFound();
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data } = await s.supabase.from("diagrams").select("object_key").eq("id", id).maybeSingle();
  if (!data) return notFound();
  const admin = createAdminClient();
  const removed = await admin.storage.from(DIAGRAM_BUCKET).remove([data.object_key as string]);
  if (removed.error) return problem(503, "No se pudo borrar la lámina", "Inténtalo de nuevo en unos minutos.");
  const { error } = await admin.from("diagrams").delete().eq("id", id).eq("owner_id", s.userId);
  if (error) return fromDbError(error, ROUTE, s.userId);
  return new Response(null, { status: 204 });
}
