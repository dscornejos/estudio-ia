import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, readJson, requireDeviceSession } from "@/lib/material/api";

const ROUTE = "/api/reviews/sync";

const bodySchema = z
  .object({
    user_id: z.guid(),
    reviews: z
      .array(z.object({ id: z.guid(), card_id: z.guid(), grade: z.int().min(1).max(4), age_s: z.number().min(0) }).strict())
      .min(1)
      .max(50),
  })
  .strict();

/**
 * Guarda respuestas hechas en el dispositivo, con o sin conexión. id lo pone el dispositivo: reenviar no
 * duplica. age_s son los segundos desde que se respondió. Una tarjeta que ya no existe vuelve como
 * "descartada". Si la sesión es de otra cuenta, 409: el dispositivo conserva las respuestas.
 */
export async function POST(request: Request) {
  const s = await requireDeviceSession();
  if (s instanceof Response) return s;
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", "Hasta 50 respuestas con id, card_id, grade (1 a 4) y age_s.");
  if (parsed.data.user_id !== s.userId) return problem(409, "La sesión es de otra cuenta");
  const { data, error } = await s.supabase.rpc("record_reviews", { p_reviews: parsed.data.reviews });
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ results: data });
}
