import { ITEM_COLUMNS, itemJson, itemNames, type ItemDb } from "@/lib/generation/items";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";
import { courseExists } from "@/lib/study/queries";

const ROUTE = "/api/courses/[id]/errors";
type Ctx = { params: Promise<{ id: string }> };

/**
 * Cuaderno de errores: preguntas falladas que aún no se dominan, primero las que tocan antes (≤ 50). De
 * las que tocan ya, van delante las que falló estando seguro (sure): son ideas equivocadas, no olvidos.
 */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id) || !(await courseExists(s.supabase, id))) return notFound();
  const { data, error, count } = await s.supabase
    .from("error_notebook")
    .select("study_item_id, fails, recovering, due_at", { count: "exact" })
    .eq("course_id", id)
    .order("due_at")
    .order("study_item_id")
    .limit(50);
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (!data?.length) return Response.json({ errors: [], total: 0 });
  const ids = data.map((e) => e.study_item_id);
  const [{ data: items, error: iErr }, { data: sureRows }] = await Promise.all([
    s.supabase.from("study_items").select(ITEM_COLUMNS).in("id", ids),
    s.supabase.from("practice_answers").select("study_item_id").in("study_item_id", ids).eq("confidence", "seguro").lt("score", 1),
  ]);
  const sure = new Set((sureRows ?? []).map((r) => r.study_item_id as string));
  if (iErr) return fromDbError(iErr, ROUTE, s.userId);
  const rows = (items ?? []) as ItemDb[];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const names = await itemNames(s.supabase, rows);
  const now = Date.now();
  return Response.json({
    errors: data.flatMap((e) => {
      const r = byId.get(e.study_item_id);
      if (!r) return [];
      const topic = r.topic_id ? (names.topics.get(r.topic_id) ?? null) : null;
      return [{ fails: e.fails, recovering: e.recovering, due_at: e.due_at, due: Date.parse(e.due_at) <= now, sure: sure.has(e.study_item_id), item: { ...itemJson(r, names.files), topic } }];
    }).sort((a, b) => Number(b.due && b.sure) - Number(a.due && a.sure)),
    total: count ?? data.length,
  });
}
