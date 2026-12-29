import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { log } from "@/lib/log";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { CAUSES, CONFIDENCES } from "@/lib/study/learner/profile";

const ROUTE = "/api/study-items/[id]/answers";
type Ctx = { params: Promise<{ id: string }> };

const confidence = z.enum(CONFIDENCES).optional();
const bodySchema = z.union([
  z.object({ answer: z.string().min(1).max(4000), confidence }).strict(),
  z.object({ self: z.union([z.literal(0), z.literal(0.5), z.literal(1)]), confidence }).strict(),
]);
const causeSchema = z.object({ answer_id: z.int().positive(), cause: z.enum(CAUSES) }).strict();

/**
 * Registra la respuesta a un ejercicio. Opción múltiple: {answer: texto elegido}, la corrige la base.
 * Los demás: {self: 0 | 0.5 | 1}. Lo que no sale del todo bien entra al cuaderno de errores.
 * confidence (opcional): qué tan seguro estaba antes de ver la respuesta.
 */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", "Envía {answer} en opción múltiple o {self: 0, 0.5 o 1} en las demás.");
  const b = parsed.data;
  const { data, error } = await s.supabase.rpc("record_practice", {
    p_item_id: id,
    p_answer: "answer" in b ? b.answer : null,
    p_self: "self" in b ? b.self : null,
  });
  if (error) return fromDbError(error, ROUTE, s.userId);
  const r = (Array.isArray(data) ? data[0] : data) as { id: number; score: number | string } | null;
  if (!r) return problem(500, "Error interno");
  if (b.confidence) {
    // La respuesta ya quedó guardada: si falla esta nota extra, no se le pide que responda otra vez.
    const noted = await s.supabase.rpc("annotate_practice", { p_answer_id: r.id, p_confidence: b.confidence });
    if (noted.error) log("error", { event: "annotate_failed", route: ROUTE, user_id: s.userId, error_code: noted.error.code });
  }
  return Response.json({ id: r.id, score: Number(r.score) });
}

/** Por qué falló una respuesta ya registrada: {answer_id, cause}. */
export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = causeSchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", `cause debe ser ${CAUSES.join(", ")}.`);
  const { error } = await s.supabase.rpc("annotate_practice", { p_answer_id: parsed.data.answer_id, p_cause: parsed.data.cause });
  if (error) return fromDbError(error, ROUTE, s.userId);
  return new Response(null, { status: 204 });
}
