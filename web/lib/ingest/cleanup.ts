import type { SupabaseClient } from "@supabase/supabase-js";
import { STAGING_BUCKET } from "./supabase-port";

/**
 * Limpieza periódica del almacenamiento de staging:
 * - reservas sin archivo (subida interrumpida) con más de 24 h → se borran (REQ-011, design.md);
 * - archivos en cuarentena con más de 7 días → se borran (REQ-014);
 * - archivos en error: su objeto de staging se borra pasadas 3 h (la URL de subida vale 2 h, así que
 *   un PUT tardío ya llegó), y la fila a los 7 días. Un archivo en error no cuenta para la cuota.
 * Devuelve cuántos archivos borró; nunca registra nombres ni contenido.
 */
export async function cleanupStaging(db: SupabaseClient, now = new Date()): Promise<number> {
  const day = 24 * 60 * 60 * 1000;
  const stale = await db
    .from("uploads")
    .select("id, object_key")
    .eq("status", "pendiente")
    .lt("created_at", new Date(now.getTime() - day).toISOString())
    .limit(200);
  const quarantined = await db
    .from("uploads")
    .select("id, object_key")
    .eq("status", "cuarentena")
    .lt("processed_at", new Date(now.getTime() - 7 * day).toISOString())
    .limit(200);
  const failed = await db
    .from("uploads")
    .select("id, object_key, created_at")
    .eq("status", "error")
    .lt("created_at", new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString())
    .limit(500);
  const failedRows = (failed.data ?? []) as { id: string; object_key: string; created_at: string }[];
  if (failedRows.length) await db.storage.from(STAGING_BUCKET).remove(failedRows.map((r) => r.object_key));
  const oldFailed = failedRows.filter((r) => new Date(r.created_at).getTime() < now.getTime() - 7 * day);

  const rows = [...(stale.data ?? []), ...(quarantined.data ?? []), ...oldFailed] as { id: string; object_key: string }[];
  if (!rows.length) return 0;
  const { error } = await db.storage.from(STAGING_BUCKET).remove(rows.map((r) => r.object_key));
  if (error) return 0;
  await db.from("uploads").delete().in("id", rows.map((r) => r.id));
  return rows.length;
}
