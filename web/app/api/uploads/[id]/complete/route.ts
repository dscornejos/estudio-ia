import { kickJobs } from "@/lib/jobs/inline";
import { fromDbError, isUuid, notFound, requireSession, UPLOAD_COLUMNS } from "@/lib/material/api";

const ROUTE = "/api/uploads/[id]/complete";
type Ctx = { params: Promise<{ id: string }> };

/** Paso 3 de la subida: el navegador terminó de subir; se encola la ingesta (202 + job_id). */
export async function POST(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data: jobId, error } = await s.supabase.rpc("mark_uploaded", { p_upload_id: id });
  if (error) return fromDbError(error, ROUTE, s.userId);
  kickJobs();
  const { data: upload } = await s.supabase.from("uploads").select(UPLOAD_COLUMNS).eq("id", id).single();
  return Response.json({ upload, job_id: jobId }, { status: 202 });
}
