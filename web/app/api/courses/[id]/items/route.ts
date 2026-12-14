import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { ITEM_COLUMNS, itemJson, type ItemDb } from "@/lib/generation/items";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

const ROUTE = "/api/courses/[id]/items";
type Ctx = { params: Promise<{ id: string }> };

const querySchema = z.object({
  type: z.enum(["flashcard", "exercise", "mcq", "open"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z.iso.datetime({ offset: true }).optional(),
});

/** Ítems generados de la materia, del más nuevo al más antiguo (paginado con before). */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const sp = new URL(request.url).searchParams;
  const parsed = querySchema.safeParse({
    type: sp.get("type") ?? undefined,
    limit: sp.get("limit") ?? undefined,
    before: sp.get("before") ?? undefined,
  });
  if (!parsed.success) return problem(422, "Datos inválidos");

  const { data: course } = await s.supabase.from("courses").select("id").eq("id", id).maybeSingle();
  if (!course) return notFound();
  let q = s.supabase.from("study_items").select(ITEM_COLUMNS).eq("course_id", id).order("created_at", { ascending: false }).limit(parsed.data.limit);
  if (parsed.data.type) q = q.eq("type", parsed.data.type);
  if (parsed.data.before) q = q.lt("created_at", parsed.data.before);
  const { data, error } = await q;
  if (error) return fromDbError(error, ROUTE, s.userId);
  const rows = (data ?? []) as ItemDb[];
  const ids = [...new Set(rows.map((r) => r.source_upload_id).filter((v): v is string => !!v))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: ups } = await s.supabase.from("uploads").select("id, file_name").in("id", ids);
    for (const u of ups ?? []) names.set(u.id, u.file_name);
  }
  return Response.json({ items: rows.map((r) => itemJson(r, names)) });
}
