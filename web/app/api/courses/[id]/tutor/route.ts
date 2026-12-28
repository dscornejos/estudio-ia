import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { monthlyTokenCap } from "@/lib/llm/metered";
import { SupabaseUsageSink } from "@/lib/llm/usage-store";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { kickTutor } from "@/lib/tutor/inline";
import { MAX_MESSAGE_CHARS, TUTOR_MODES } from "@/lib/tutor/types";

const ROUTE = "/api/courses/[id]/tutor";
type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z
  .object({
    thread_id: z.uuid().optional(),
    item_id: z.uuid().optional(),
    mode: z.enum(TUTOR_MODES),
    text: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
  })
  .strict();

/** Conversaciones recientes con el tutor en este curso. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data: course } = await s.supabase.from("courses").select("id").eq("id", id).maybeSingle();
  if (!course) return notFound();
  const { data, error } = await s.supabase
    .from("tutor_threads")
    .select("id, title, updated_at")
    .eq("course_id", id)
    .order("updated_at", { ascending: false })
    .limit(20);
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ threads: data ?? [] });
}

/** Envía un mensaje: 202 {thread_id, message_id}. La respuesta llega en GET /api/tutor/{thread_id}. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", `Escribe un mensaje de hasta ${MAX_MESSAGE_CHARS} caracteres.`);

  const cap = monthlyTokenCap();
  if (cap > 0) {
    const used = await new SupabaseUsageSink(s.supabase).tokensThisMonth().catch(() => 0);
    if (used >= cap) return problem(429, "Alcanzaste el tope mensual de uso de la IA", "Se renueva el primer día del mes.");
  }

  const b = parsed.data;
  const { data, error } = await s.supabase.rpc("ask_tutor", {
    p_course_id: id,
    p_thread_id: b.thread_id ?? null,
    p_item_id: b.item_id ?? null,
    p_mode: b.mode,
    p_content: b.text,
  });
  if (error?.code === "EI409") return problem(409, "Aún no hay material listo", "Sube material y espera a que termine de procesarse.");
  if (error?.code === "EI423") return problem(409, "El tutor todavía está respondiendo", "Espera su respuesta antes de enviar otro mensaje.");
  if (error) return fromDbError(error, ROUTE, s.userId);
  const row = (data as { thread_id: string; message_id: string }[])[0];
  kickTutor();
  return Response.json(row, { status: 202, headers: { location: `/api/tutor/${row.thread_id}` } });
}
