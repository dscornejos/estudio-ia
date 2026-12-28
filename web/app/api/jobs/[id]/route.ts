import { kickJobs } from "@/lib/jobs/inline";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

const ROUTE = "/api/jobs/[id]";
type Ctx = { params: Promise<{ id: string }> };

/** Dónde leer el resultado de un trabajo terminado. */
function resultRef(d: { kind: string; upload_id: string | null; course_id: string | null; result_ref: string | null }): string | null {
  if (d.kind === "ingest") return d.upload_id ? `/api/uploads/${d.upload_id}` : null;
  if (!d.course_id) return null;
  if (d.kind === "plan") return `/api/courses/${d.course_id}/plan`;
  if (d.kind === "mock") return d.result_ref ? `/api/mocks/${d.result_ref}` : null;
  return `/api/courses/${d.course_id}/items?type=${d.kind === "flashcards" ? "flashcard" : "practice"}`;
}

/** Estado de un trabajo largo (ingesta o generación). Nunca devuelve contenido, solo cifras y códigos. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase
    .from("jobs")
    .select("id, kind, status, progress, upload_id, course_id, result_ref, result, last_error_code, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (!data) return notFound();
  // Sin worker aparte, consultar el estado también retoma lo pendiente (reintentos, tramos sueltos).
  if (data.status === "pendiente" || data.status === "en_curso") kickJobs();
  return Response.json({
    id: data.id,
    kind: data.kind,
    status: data.status,
    progress: data.progress,
    result_ref: data.status === "hecho" || data.kind === "ingest" ? resultRef(data) : null,
    /** Generación: {created, discarded, warnings[], pages_without_text}. */
    result: data.result ?? null,
    error_code: data.last_error_code,
  });
}
