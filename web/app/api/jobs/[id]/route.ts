import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

const ROUTE = "/api/jobs/[id]";
type Ctx = { params: Promise<{ id: string }> };

/** Estado de un trabajo largo (ingesta). Nunca devuelve contenido, solo códigos. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase
    .from("jobs")
    .select("id, kind, status, progress, upload_id, last_error_code, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (!data) return notFound();
  return Response.json({
    id: data.id,
    kind: data.kind,
    status: data.status,
    progress: data.progress,
    result_ref: data.upload_id ? `/api/uploads/${data.upload_id}` : null,
    error_code: data.last_error_code,
  });
}
