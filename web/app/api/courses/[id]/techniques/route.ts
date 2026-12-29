import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { TECHNIQUE_IDS } from "@/lib/study/techniques";

const ROUTE = "/api/courses/[id]/techniques";
type Ctx = { params: Promise<{ id: string }> };

const score = z.number().min(0).max(1);
const bodySchema = z
  .object({
    technique: z.enum(TECHNIQUE_IDS),
    topic_id: z.uuid().nullable().default(null),
    /** null: la técnica no se puntúa. */
    score: score.nullable(),
    items: z.int().min(0).max(500),
    duration_s: z.int().min(0),
    results: z.array(z.object({ item_id: z.uuid(), score }).strict()).max(200).default([]),
  })
  .strict();

/** Registra una sesión terminada. No cambia el calendario de repasos. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos");
  const b = parsed.data;
  const { data, error } = await s.supabase.rpc("record_technique", {
    p_course_id: id,
    p_technique: b.technique,
    p_topic_id: b.topic_id,
    p_score: b.score === null ? null : Math.round(b.score * 1000) / 1000,
    p_items: b.items,
    p_duration_s: Math.min(b.duration_s, 14_400),
    p_results: b.results,
  });
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ id: data }, { status: 201 });
}
