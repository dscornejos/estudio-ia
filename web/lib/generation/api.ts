import "server-only";
import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { kickJobs } from "@/lib/jobs/inline";
import { monthlyTokenCap } from "@/lib/llm/metered";
import { llmProvider, PROVIDER_KEY } from "@/lib/llm/models";
import { SupabaseUsageSink } from "@/lib/llm/usage-store";
import { fromDbError, isUuid, notFound, readJson, requireSession, type Session } from "@/lib/material/api";
import type { GenerationKind } from "./run";

const LIMITS: Record<Exclude<GenerationKind, "plan" | "sheet">, number> = { flashcards: 50, exercises: 20, mock: 60 };

export function generationSchema(kind: Exclude<GenerationKind, "plan" | "sheet">) {
  const base = { count: z.int().min(1).max(LIMITS[kind]).optional(), topic_id: z.uuid().optional() };
  if (kind === "flashcards") return z.object(base).strict();
  const practice = { ...base, focus: z.literal("flojos").optional(), difficulty: z.enum(["basico", "intermedio", "avanzado"]).optional() };
  return kind === "mock"
    ? z.object({ ...practice, time_limit_min: z.int().min(5).max(240).optional(), like_exam: z.literal(true).optional() }).strict()
    : z.object(practice).strict();
}

/**
 * POST de generación: valida, aplica el tope mensual de tokens (429) y encola el trabajo.
 * Responde 202 {job_id}; el cliente sigue el estado en GET /api/jobs/{id}. Idempotente: si ya hay
 * un trabajo igual en curso para la materia, devuelve ese.
 */
export async function enqueueGeneration(request: Request, courseId: string, kind: Exclude<GenerationKind, "sheet">, route: string): Promise<Response> {
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(courseId)) return notFound();

  let params: Record<string, unknown> = {};
  if (kind !== "plan") {
    const raw = (await readJson(request)) ?? {};
    const parsed = generationSchema(kind).safeParse(raw);
    if (!parsed.success) return problem(422, "Datos inválidos", `Revisa la cantidad (máximo ${LIMITS[kind]}).`);
    params = parsed.data;
  }

  const fn = kind === "mock" || kind === "exercises" ? "enqueue_practice" : "enqueue_generation";
  return launch(s, fn, { p_course_id: courseId, p_kind: kind, p_params: params }, route);
}

/** Pide la ficha de un tema. Igual que enqueueGeneration, con su propia función en la base. */
export async function enqueueSheet(request: Request, courseId: string, route: string): Promise<Response> {
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(courseId)) return notFound();
  const parsed = z.object({ topic_id: z.uuid() }).strict().safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", "Elige un tema.");
  return launch(s, "enqueue_sheet", { p_course_id: courseId, p_topic_id: parsed.data.topic_id }, route);
}

/** Aplica el tope mensual, encola con la función dada y responde 202 {job_id}. */
async function launch(s: Session, fn: string, args: Record<string, unknown>, route: string): Promise<Response> {
  // Sin credencial no hay quien genere: decirlo ahora, no después de esperar en la cola.
  if (!process.env[PROVIDER_KEY[llmProvider(process.env)]]) {
    return problem(503, "La generación con IA está apagada", "Lo que ya tienes sigue funcionando.");
  }
  const cap = monthlyTokenCap();
  if (cap > 0) {
    const used = await new SupabaseUsageSink(s.supabase).tokensThisMonth().catch(() => 0);
    if (used >= cap) return problem(429, "Alcanzaste el tope mensual de generación con IA", "Se renueva el primer día del mes.");
  }

  const { data, error } = await s.supabase.rpc(fn, args);
  if (error?.code === "EI423") {
    return problem(409, "Ya hay una generación de este tipo en curso", "Espera a que termine para pedir otra.");
  }
  if (error?.code === "EI409") {
    return problem(409, "Aún no hay material listo", "Sube material y espera a que termine de procesarse.");
  }
  if (error) return fromDbError(error, route, s.userId);
  kickJobs();
  return Response.json({ job_id: data }, { status: 202, headers: { location: `/api/jobs/${data}` } });
}
