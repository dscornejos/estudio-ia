import { z } from "zod";
import { enqueueGeneration } from "@/lib/generation/api";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { DOMAINS, METHODOLOGIES } from "@/lib/study/core";

const ROUTE = "/api/courses/[id]/plan";
type Ctx = { params: Promise<{ id: string }> };

const PLAN_COLUMNS =
  "id, course_id, subject, domain, level, methodology_id, methods, rationale, confidence, fallback_used, edited_at, created_at";

const patchSchema = z
  .object({
    subject: z.string().trim().min(1).max(200).optional(),
    domain: z.enum(DOMAINS).optional(),
  })
  .strict()
  .refine((v) => v.subject !== undefined || v.domain !== undefined, "Nada que cambiar");

/** Plan de estudio vigente de la materia (el más reciente). 404 si aún no hay. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase
    .from("study_plans")
    .select(PLAN_COLUMNS)
    .eq("course_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (!data) return notFound();
  return Response.json(data);
}

/** Genera (o regenera) el plan con IA. 202 {job_id}. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  return enqueueGeneration(request, id, "plan", ROUTE);
}

/**
 * Corrige la materia o el dominio del plan vigente. La metodología se recalcula con la tabla
 * determinista del núcleo (no se llama al modelo); la próxima generación usa el plan corregido.
 */
export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = patchSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) return problem(422, "Datos inválidos");

  const { data: current, error: readErr } = await s.supabase
    .from("study_plans")
    .select("id, domain, methods")
    .eq("course_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (readErr) return fromDbError(readErr, ROUTE, s.userId);
  if (!current) return notFound();

  const update: Record<string, unknown> = { edited_at: new Date().toISOString() };
  if (parsed.data.subject) update.subject = parsed.data.subject;
  // Si el tipo de materia no cambia, el plan conserva lo que se dedujo del material.
  if (parsed.data.domain && parsed.data.domain !== current.domain) {
    const m = METHODOLOGIES[parsed.data.domain];
    update.domain = parsed.data.domain;
    update.methodology_id = m.id;
    update.methods = {
      name: m.name,
      techniques: m.techniques,
      why: m.why,
      flashcard_share: m.flashcardShare,
      exercise_formats: m.exerciseFormats,
      // Los temas salen del material y siguen valiendo; lo que se suele preguntar era de la otra materia.
      topics: (current.methods as { topics?: unknown } | null)?.topics ?? [],
      focus: [],
    };
  }
  const { data, error } = await s.supabase.from("study_plans").update(update).eq("id", current.id).select(PLAN_COLUMNS).single();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json(data);
}
