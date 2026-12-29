import { problem } from "@/lib/http/problem";
import { fromDbError, requireDeviceSession } from "@/lib/material/api";

const ROUTE = "/api/offline";

/**
 * Tarjetas para guardar en el dispositivo y repasar sin conexión (próximos 7 días, hasta 200 por curso).
 * user_id es la cuenta que activó el guardado: si la sesión es de otra, 409 y el dispositivo borra lo suyo.
 */
export async function GET(request: Request) {
  const s = await requireDeviceSession();
  if (s instanceof Response) return s;
  if (new URL(request.url).searchParams.get("user_id") !== s.userId) return problem(409, "La sesión es de otra cuenta");
  // Al abrir la app el dispositivo solo pregunta de quién es la sesión.
  if (new URL(request.url).searchParams.has("check")) return new Response(null, { status: 204 });
  const { data, error } = await s.supabase.rpc("offline_cards");
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ decks: data ?? [] }, { headers: { "cache-control": "no-store" } });
}
