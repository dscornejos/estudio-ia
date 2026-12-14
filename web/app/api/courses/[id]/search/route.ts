import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";
import { searchSchema } from "@/lib/material/schemas";
import { snippetParts } from "@/lib/material/snippet";

const ROUTE = "/api/courses/[id]/search";
type Ctx = { params: Promise<{ id: string }> };

/** Búsqueda de texto completo (español) en el material propio de una materia. */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = searchSchema.safeParse({ q: new URL(request.url).searchParams.get("q") ?? "" });
  if (!parsed.success) return problem(422, "Escribe al menos 2 caracteres para buscar");

  const { data: course } = await s.supabase.from("courses").select("id").eq("id", id).maybeSingle();
  if (!course) return notFound();
  const { data: rows, error } = await s.supabase.rpc("search_chunks", { p_course_id: id, p_query: parsed.data.q, p_limit: 20 });
  if (error) return fromDbError(error, ROUTE, s.userId);
  const results = (rows ?? []) as {
    chunk_id: string;
    upload_id: string;
    page_start: number;
    page_end: number;
    match_page: number;
    snippet: string;
  }[];
  const ids = [...new Set(results.map((r) => r.upload_id))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: uploads } = await s.supabase.from("uploads").select("id, file_name").in("id", ids);
    for (const u of uploads ?? []) names.set(u.id, u.file_name);
  }
  return Response.json({
    results: results.map((r) => ({
      chunk_id: r.chunk_id,
      upload_id: r.upload_id,
      file_name: names.get(r.upload_id) ?? "",
      page_start: r.page_start,
      page_end: r.page_end,
      /** Página donde está la coincidencia (la primera del trozo que la contiene). */
      page: r.match_page ?? r.page_start,
      ...snippetParts(r.snippet),
    })),
  });
}
