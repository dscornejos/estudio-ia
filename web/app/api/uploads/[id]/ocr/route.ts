import { problem } from "@/lib/http/problem";
import { kickJobs } from "@/lib/jobs/inline";
import { createLlm } from "@/lib/llm/provider";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

const ROUTE = "/api/uploads/[id]/ocr";
type Ctx = { params: Promise<{ id: string }> };

/** Pide leer con IA las páginas que el lector local no entendió (202 + job_id). */
export async function POST(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  if (!createLlm()) return problem(503, "La IA no está configurada", "Falta la clave del proveedor de IA.");
  const { data: jobId, error } = await s.supabase.rpc("enqueue_ocr", { p_upload_id: id });
  if (error) return fromDbError(error, ROUTE, s.userId);
  kickJobs();
  return Response.json({ job_id: jobId }, { status: 202 });
}
