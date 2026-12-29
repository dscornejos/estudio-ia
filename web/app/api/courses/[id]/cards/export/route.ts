import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";
import { ankiHeader, ankiRow, CSV_HEADER, csvRow } from "@/lib/study/deck/csv";
import { filterFrom, searchArgs, type CardRow } from "@/lib/study/deck/schemas";

const ROUTE = "/api/courses/[id]/cards/export";
type Ctx = { params: Promise<{ id: string }> };
const PAGE = 1000;

/** Descarga las tarjetas visibles (con los filtros que se pidan) como CSV o como texto que Anki importa. */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const format = new URL(request.url).searchParams.get("format");
  const f = filterFrom(request.url);
  if (!f.success || (format !== "csv" && format !== "anki")) return problem(422, "Datos inválidos", "Elige el formato: csv o anki.");
  const { data: course } = await s.supabase.from("courses").select("name").eq("id", id).maybeSingle();
  if (!course) return notFound();
  const { data: topics, error: topicsError } = await s.supabase.from("topics").select("id, name").eq("course_id", id).limit(1000);
  if (topicsError) return fromDbError(topicsError, ROUTE, s.userId);
  const topicName = new Map((topics ?? []).map((t) => [t.id as string, t.name as string]));

  const parts = [format === "csv" ? CSV_HEADER : ankiHeader(course.name as string)];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await s.supabase.rpc("search_cards", { ...searchArgs(id, f.data, PAGE, offset), p_oldest_first: true });
    if (error) return fromDbError(error, ROUTE, s.userId);
    const rows = (data ?? []) as CardRow[];
    // Del más antiguo al más nuevo, como se crearon o venían en el archivo.
    parts.push(rows.map((r) => (format === "csv" ? csvRow : ankiRow)({ ...r, topic: r.topic_id ? (topicName.get(r.topic_id) ?? null) : null })).join(""));
    if (rows.length < PAGE) break;
  }

  const slug = (course.name as string).normalize("NFD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).toLowerCase() || "tarjetas";
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      for (const p of parts) controller.enqueue(encoder.encode(p));
      controller.close();
    },
  });
  return new Response(body, {
    headers: {
      "content-type": `${format === "csv" ? "text/csv" : "text/plain"}; charset=utf-8`,
      "content-disposition": `attachment; filename="${slug}.${format === "csv" ? "csv" : "txt"}"`,
      "cache-control": "no-store",
    },
  });
}
