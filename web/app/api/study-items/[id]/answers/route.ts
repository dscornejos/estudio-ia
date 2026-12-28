import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";

const ROUTE = "/api/study-items/[id]/answers";
type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.union([
  z.object({ answer: z.string().min(1).max(4000) }).strict(),
  z.object({ self: z.union([z.literal(0), z.literal(0.5), z.literal(1)]) }).strict(),
]);

/**
 * Registra la respuesta a un ejercicio. Opción múltiple: {answer: texto elegido}, la corrige la base.
 * Los demás: {self: 0 | 0.5 | 1}. Lo que no sale del todo bien entra al cuaderno de errores.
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
  const r = (Array.isArray(data) ? data[0] : data) as { score: number | string } | null;
  if (!r) return problem(500, "Error interno");
  return Response.json({ score: Number(r.score) });
}
