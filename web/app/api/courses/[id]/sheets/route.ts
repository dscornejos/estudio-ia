import { problem } from "@/lib/http/problem";
import { enqueueSheet } from "@/lib/generation/api";
import type { ApiSource } from "@/lib/generation/client";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";
import type { SheetSource } from "@/lib/study/core/sheet";
import { courseExists } from "@/lib/study/queries";

const ROUTE = "/api/courses/[id]/sheets";
type Ctx = { params: Promise<{ id: string }> };

/** Ficha vigente de un tema (?topic_id=) o null, y el trabajo que la está creando, si lo hay. */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const topicId = new URL(request.url).searchParams.get("topic_id") ?? "";
  if (!isUuid(topicId)) return problem(422, "Datos inválidos", "Falta topic_id.");
  if (!(await courseExists(s.supabase, id))) return notFound();
  const [sheet, job] = await Promise.all([
    s.supabase.from("topic_sheets").select("id, body, sources, created_at").eq("course_id", id).eq("topic_id", topicId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    s.supabase.from("jobs").select("id").eq("course_id", id).eq("kind", "sheet").eq("params->>focus_topic_id", topicId).in("status", ["pendiente", "en_curso"]).limit(1).maybeSingle(),
  ]);
  const error = sheet.error ?? job.error;
  if (error) return fromDbError(error, ROUTE, s.userId);
  const headers = { "cache-control": "no-store" };
  const job_id = job.data?.id ?? null;
  if (!sheet.data) return Response.json({ sheet: null, job_id }, { headers });

  const stored = sheet.data.sources as (SheetSource | { deleted: true })[];
  const ids = [...new Set(stored.flatMap((x) => ("deleted" in x ? [] : [x.upload_id])))];
  const { data: files } = ids.length ? await s.supabase.from("uploads").select("id, file_name").in("id", ids) : { data: [] };
  const names = new Map((files ?? []).map((f) => [f.id as string, f.file_name as string]));
  const sources: ApiSource[] = stored.map((x) => ("deleted" in x ? x : { chunk_id: null, ...x, file_name: names.get(x.upload_id) ?? "" }));
  return Response.json({ sheet: { id: sheet.data.id, created_at: sheet.data.created_at, body: sheet.data.body, sources }, job_id }, { headers });
}

/** Pide a la IA la ficha de un tema {topic_id}: una sola llamada. 202 {job_id}. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  return enqueueSheet(request, id, ROUTE);
}
