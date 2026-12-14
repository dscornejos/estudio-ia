import { problem } from "@/lib/http/problem";
import { createAdminClient, MATERIAL_BUCKET, STAGING_BUCKET } from "@/lib/material/admin";
import { fromDbError, isUuid, notFound, requireSession, UPLOAD_COLUMNS } from "@/lib/material/api";

const ROUTE = "/api/uploads/[id]";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase.from("uploads").select(UPLOAD_COLUMNS).eq("id", id).maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? Response.json({ upload: data }) : notFound();
}

/** Borra el original (staging y definitivo) y, en cascada, texto, trozos y trabajos (REQ-016). */
export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data: upload } = await s.supabase.from("uploads").select("id, object_key").eq("id", id).maybeSingle();
  if (!upload) return notFound();
  const admin = createAdminClient();
  for (const bucket of [MATERIAL_BUCKET, STAGING_BUCKET]) {
    const { error } = await admin.storage.from(bucket).remove([upload.object_key]);
    if (error) return problem(503, "No se pudo borrar el archivo", "Inténtalo de nuevo en unos minutos.");
  }
  // Sin delete directo para el estudiante (cuota y REQ-016): borra la clave de servicio, ya comprobado el dueño.
  const { error } = await admin.from("uploads").delete().eq("id", id).eq("owner_id", s.userId);
  if (error) return fromDbError(error, ROUTE, s.userId);
  return new Response(null, { status: 204 });
}
