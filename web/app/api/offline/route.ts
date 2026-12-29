import { problem } from "@/lib/http/problem";
import { fromDbError, requireDeviceSession } from "@/lib/material/api";
import { studyPreferences } from "@/lib/study/queries";
import { dayKey, dayStart } from "@/lib/study/today";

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
  const now = new Date();
  // Con la meta y lo hecho hoy, el dispositivo dice las mismas tarjetas «para hoy» que la portada.
  const [{ data, error }, prefs, done] = await Promise.all([
    s.supabase.rpc("offline_cards"),
    studyPreferences(s.supabase),
    s.supabase.from("card_schedule").select("study_item_id", { count: "exact", head: true }).gte("last_reviewed_at", dayStart(now)),
  ]);
  if (error ?? done.error) return fromDbError((error ?? done.error)!, ROUTE, s.userId);
  return Response.json({ decks: data ?? [], pace: { daily: prefs.daily_cards, day: dayKey(now), done: done.count ?? 0 } }, { headers: { "cache-control": "no-store" } });
}
