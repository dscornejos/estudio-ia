import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { kickJobs } from "@/lib/jobs/inline";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";

const ROUTE = "/api/jobs/[id]";
type Ctx = { params: Promise<{ id: string }> };

/** Dónde leer el resultado de un trabajo terminado. */
function resultRef(d: { kind: string; upload_id: string | null; course_id: string | null; result_ref: string | null; params: unknown }): string | null {
  if (d.kind === "ingest" || d.kind === "ocr") return d.upload_id ? `/api/uploads/${d.upload_id}` : null;
  if (!d.course_id) return null;
  if (d.kind === "plan") return `/api/courses/${d.course_id}/plan`;
  if (d.kind === "sheet") return `/api/courses/${d.course_id}/sheets?topic_id=${(d.params as { focus_topic_id?: string } | null)?.focus_topic_id ?? ""}`;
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
    .select("id, kind, status, progress, upload_id, course_id, params, result_ref, result, last_error_code, run_after, updated_at")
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
    /** Generación: {created, discarded, warnings[], pages_without_text}. En flashcards se va llenando mientras corre. */
    result: data.result ?? null,
    error_code: data.last_error_code,
    /** En espera tras un fallo pasajero o por cuota: cuándo sigue solo. */
    resume_at: data.status === "pendiente" && data.last_error_code && Date.parse(data.run_after) > Date.now() ? data.run_after : null,
  });
}

const patchSchema = z.object({ action: z.enum(["cancel", "resume"]) }).strict();

/** Cancela una generación en curso o en espera (lo ya creado se conserva), o reintenta ya una que espera. */
export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = patchSchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", "action debe ser cancel o resume.");
  const { error } = await s.supabase.rpc(parsed.data.action === "cancel" ? "cancel_generation" : "resume_generation", { p_job_id: id });
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (parsed.data.action === "resume") kickJobs();
  return new Response(null, { status: 204 });
}
