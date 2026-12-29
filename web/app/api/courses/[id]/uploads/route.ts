import { problem } from "@/lib/http/problem";
import { kickJobs } from "@/lib/jobs/inline";
import { log } from "@/lib/log";
import { createAdminClient, STAGING_BUCKET } from "@/lib/material/admin";
import { fromDbError, isUuid, notFound, readJson, requireSession, UPLOAD_COLUMNS } from "@/lib/material/api";
import { hasUploadExtension, howToConvert, type OcrState } from "@/lib/material/kinds";
import { createUploadSchema, fieldErrors, MAX_UPLOAD_BYTES } from "@/lib/material/schemas";

const ROUTE = "/api/courses/[id]/uploads";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data: course } = await s.supabase.from("courses").select("id").eq("id", id).maybeSingle();
  if (!course) return notFound();
  const [uploads, storage] = await Promise.all([
    s.supabase.from("uploads").select(UPLOAD_COLUMNS).eq("course_id", id).order("created_at", { ascending: false }),
    s.supabase.rpc("my_storage").maybeSingle(),
  ]);
  if (uploads.error) return fromDbError(uploads.error, ROUTE, s.userId);
  // Cómo va la lectura de las páginas que son una imagen: el último trabajo de cada archivo que aún las tiene.
  const waiting = uploads.data.filter((u) => u.status === "listo" && (u.ocr_pages ?? 0) > 0).map((u) => u.id);
  const reads = waiting.length
    ? await s.supabase.from("jobs").select("upload_id, status, progress, params, last_error_code, run_after").eq("kind", "ocr").in("upload_id", waiting).order("created_at", { ascending: false })
    : null;
  if (reads?.error) return fromDbError(reads.error, ROUTE, s.userId);
  const latest = new Map<string, OcrState>();
  for (const j of reads?.data ?? []) {
    if (latest.has(j.upload_id)) continue;
    const active = j.status === "pendiente" || j.status === "en_curso";
    latest.set(j.upload_id, {
      active,
      engine: (j.params as { engine?: string } | null)?.engine === "ia" ? "ia" : "local",
      progress: j.progress,
      error_code: j.last_error_code,
      resume_at: active && j.last_error_code && Date.parse(j.run_after) > Date.now() ? j.run_after : null,
    });
  }
  // Sin worker aparte, mirar la lista también retoma lo pendiente (tramos sueltos, reintentos).
  if ([...latest.values()].some((o) => o.active)) kickJobs();
  return Response.json({ uploads: uploads.data.map((u) => ({ ...u, ocr: latest.get(u.id) ?? null })), storage: storage.data ?? null });
}

/**
 * Paso 1 de la subida: valida y reserva (tamaño, tipo declarado, cuota, declaración de derechos)
 * y devuelve una URL firmada para subir al área de staging privada. El archivo solo pasa al
 * almacenamiento definitivo después de que el worker lo valide por contenido y lo analice.
 */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = createUploadSchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", fieldErrors(parsed.error));
  const { file_name, bytes, kind, rights_accepted } = parsed.data;
  if (!hasUploadExtension(file_name)) {
    return problem(415, "Tipo de archivo no admitido", howToConvert(file_name));
  }
  if (bytes > MAX_UPLOAD_BYTES) return problem(413, "Archivo demasiado grande", "El límite es 50 MB por archivo.");

  const { data: uploadId, error } = await s.supabase.rpc("create_upload", {
    p_course_id: id,
    p_file_name: file_name,
    p_bytes: bytes,
    p_kind: kind,
    p_rights_accepted: rights_accepted,
  });
  if (error) return fromDbError(error, ROUTE, s.userId);

  const admin = createAdminClient();
  const { data: upload } = await s.supabase.from("uploads").select(`${UPLOAD_COLUMNS}, object_key`).eq("id", uploadId).maybeSingle();
  const signed = upload ? await admin.storage.from(STAGING_BUCKET).createSignedUploadUrl(upload.object_key) : null;
  if (!upload || !signed?.data) {
    log("error", { event: "signed_upload_url_failed", route: ROUTE, user_id: s.userId });
    await admin.from("uploads").delete().eq("id", uploadId).eq("owner_id", s.userId);
    return problem(503, "No se pudo preparar la subida", "Inténtalo de nuevo en unos minutos.");
  }
  const { object_key: _omit, ...publicUpload } = upload;
  void _omit;
  return Response.json({ upload: publicUpload, upload_url: signed.data.signedUrl }, { status: 201 });
}
