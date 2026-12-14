import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

const ROUTE = "/api/uploads/[id]/text";
type Ctx = { params: Promise<{ id: string }> };

/** Texto extraído de una página (por defecto la 1). 409 mientras el archivo no esté listo. */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const pageParam = new URL(request.url).searchParams.get("page") ?? "1";
  const page = Number(pageParam);
  if (!Number.isInteger(page) || page < 1) return problem(422, "Datos inválidos", "page");

  const { data: upload, error } = await s.supabase.from("uploads").select("status, pages").eq("id", id).maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (!upload) return notFound();
  if (upload.status !== "listo") return problem(409, "El archivo aún no está listo");

  const { data: pages, error: textError } = await s.supabase
    .from("upload_texts")
    .select("page, content, source")
    .eq("upload_id", id)
    .eq("page", page);
  if (textError) return fromDbError(textError, ROUTE, s.userId);
  return Response.json({ pages: pages ?? [], total_pages: upload.pages ?? 0 });
}
