import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const STAGING_BUCKET = "material-staging";
export const MATERIAL_BUCKET = "material";
export const DIAGRAM_BUCKET = "laminas";

/**
 * Cliente con la clave secreta (salta RLS). Solo para el almacenamiento privado y el worker:
 * emitir URL firmadas tras comprobar el dueño con el cliente de sesión, y borrar objetos.
 * Nunca se usa para leer filas en nombre de un estudiante.
 */
export function createAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("configuración de almacenamiento incompleta");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
