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
