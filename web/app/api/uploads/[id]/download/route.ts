import { problem } from "@/lib/http/problem";
import { createAdminClient, MATERIAL_BUCKET } from "@/lib/material/admin";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

const ROUTE = "/api/uploads/[id]/download";
const EXPIRES_IN = 300; // REQ-013: ≤ 5 minutos
type Ctx = { params: Promise<{ id: string }> };

/** URL firmada de descarga, emitida solo tras comprobar el dueño con la sesión (RLS). */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data: upload, error } = await s.supabase.from("uploads").select("status, object_key, file_name").eq("id", id).maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (!upload) return notFound();
  if (upload.status !== "listo") return problem(409, "El archivo aún no está disponible");
  const { data, error: signError } = await createAdminClient()
    .storage.from(MATERIAL_BUCKET)
    .createSignedUrl(upload.object_key, EXPIRES_IN, { download: upload.file_name });
  if (signError || !data) return problem(503, "No se pudo preparar la descarga");
  return Response.json({ url: data.signedUrl, expires_in: EXPIRES_IN }, { headers: { "cache-control": "no-store" } });
}
