import { problem } from "@/lib/http/problem";
import { createAdminClient, DIAGRAM_BUCKET } from "@/lib/material/admin";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";
import { log } from "@/lib/log";
import { createDiagramSchema, DIAGRAM_COLUMNS, diagramJson, MAX_DIAGRAM_BYTES } from "@/lib/study/boards";
import { jpegSize } from "@/lib/study/jpeg";
import { courseExists } from "@/lib/study/queries";
import { parseCleanJson } from "@/lib/text/invisible";

const ROUTE = "/api/courses/[id]/diagrams";
/** La imagen más los campos del formulario. */
const MAX_FORM_BYTES = MAX_DIAGRAM_BYTES + 64 * 1024;
type Ctx = { params: Promise<{ id: string }> };

/** Láminas de la materia, la más nueva primero. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id) || !(await courseExists(s.supabase, id))) return notFound();
  const { data, error } = await s.supabase.from("diagrams").select(DIAGRAM_COLUMNS).eq("course_id", id).order("created_at", { ascending: false }).limit(500);
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ diagrams: (data ?? []).map(diagramJson) }, { headers: { "cache-control": "no-store" } });
}

const tooBig = () => problem(413, "Imagen demasiado grande", "Recorta la parte que quieras estudiar e inténtalo de nuevo.");

/** Crea una lámina. Formulario con `image` (JPEG ya reducido por el navegador) y `meta` (JSON). */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  // Sin tamaño declarado no se lee: evitaría el tope.
  const declared = Number(request.headers.get("content-length") ?? NaN);
  if (!Number.isFinite(declared)) return problem(411, "Falta el tamaño de la petición");
  if (declared > MAX_FORM_BYTES) return tooBig();
  const form = await request.formData().catch(() => null);
  const image = form?.get("image");
  let meta: unknown;
  try {
    meta = parseCleanJson(String(form?.get("meta")));
  } catch {
    meta = undefined;
  }
  const parsed = createDiagramSchema.safeParse(meta);
  if (!parsed.success || !image || typeof image === "string") return problem(422, "Datos inválidos");
  if (image.size > MAX_DIAGRAM_BYTES) return tooBig();
  const bytes = new Uint8Array(await image.arrayBuffer());
  const size = jpegSize(bytes);
  if (!size) return problem(415, "Tipo de imagen no admitido");
  if (size.width > 4000 || size.height > 4000) return tooBig();

  const m = parsed.data;
  const { data, error } = await s.supabase.rpc("create_diagram", {
    p_course_id: id, p_topic_id: m.topic_id, p_upload_id: m.upload_id, p_page: m.page, p_title: m.title,
    p_bytes: bytes.length, p_width: size.width, p_height: size.height, p_regions: m.regions,
  });
  if (error) return fromDbError(error, ROUTE, s.userId);
  const row = data as unknown as { id: string; object_key: string };
  const admin = createAdminClient();
  const stored = await admin.storage.from(DIAGRAM_BUCKET).upload(row.object_key, bytes, { contentType: "image/jpeg" });
  if (stored.error) {
    log("error", { event: "diagram_upload_failed", route: ROUTE, user_id: s.userId });
    await admin.from("diagrams").delete().eq("id", row.id).eq("owner_id", s.userId);
    return problem(503, "No se pudo guardar la imagen", "Inténtalo de nuevo en unos minutos.");
  }
  const { data: saved, error: readError } = await s.supabase.from("diagrams").select(DIAGRAM_COLUMNS).eq("id", row.id).single();
  if (readError) return fromDbError(readError, ROUTE, s.userId);
  return Response.json({ diagram: diagramJson(saved) }, { status: 201 });
}
