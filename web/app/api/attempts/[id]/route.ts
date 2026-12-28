import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { ATTEMPT_COLUMNS, correctionJson, type AttemptDb } from "@/lib/generation/attempt";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";

const ROUTE = "/api/attempts/[id]";
type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z
  .object({ answers: z.record(z.uuid(), z.string().max(4000)).refine((a) => Object.keys(a).length <= 100) })
  .strict();

/**
 * Envía las respuestas y corrige. answers = {<id del ítem>: texto de la opción elegida o respuesta libre}.
 * Devuelve la corrección con respuestas modelo y citas (que GET /api/mocks/{id} oculta). 409 si ya se envió.
 */
export async function PUT(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", "Envía {answers: {<id de pregunta>: respuesta}} con hasta 100 respuestas.");

  const { data, error } = await s.supabase.rpc("submit_attempt", { p_attempt_id: id, p_answers: parsed.data.answers });
  if (error?.code === "EI409") return problem(409, "Este intento ya se envió", "Empieza un intento nuevo para repetir el simulacro.");
  if (error) return fromDbError(error, ROUTE, s.userId);
  const out = await correctionJson(s.supabase, data as AttemptDb);
  if (out.error) return fromDbError(out.error, ROUTE, s.userId);
  return Response.json(out.body);
}

/** Corrección de un intento ya enviado (para repasarlo después). 409 si aún no se envió. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase.from("mock_attempts").select(ATTEMPT_COLUMNS).eq("id", id).maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (!data) return notFound();
  if (!data.submitted_at) return problem(409, "El intento aún no se envió");
  const out = await correctionJson(s.supabase, data as AttemptDb);
  if (out.error) return fromDbError(out.error, ROUTE, s.userId);
  return Response.json(out.body);
}

const selfSchema = z.object({ item_id: z.uuid(), self: z.union([z.literal(0), z.literal(0.5), z.literal(1)]) }).strict();

/** Autoevalúa una pregunta abierta de un intento ya enviado: 0 no me salió, 0.5 a medias, 1 me salió. */
export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = selfSchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", "self debe ser 0, 0.5 o 1.");
  const { error } = await s.supabase.rpc("grade_open_answer", { p_attempt_id: id, p_item_id: parsed.data.item_id, p_self: parsed.data.self });
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ item_id: parsed.data.item_id, self: parsed.data.self });
}
