import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { problem } from "@/lib/http/problem";
import { log } from "@/lib/log";
import { createClient, currentUser } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID.test(v);

export const UPLOAD_COLUMNS = "id, course_id, file_name, kind, status, error_code, bytes, pages, ocr_pages, mime, created_at, processed_at";
export const COURSE_COLUMNS = "id, name, subject_area, language, created_at, exam_date";

export type Session = { supabase: SupabaseClient; userId: string };

/**
 * Sesión validada contra el servidor de Auth (currentUser usa getUser: una sesión cerrada en otro
 * dispositivo deja de valer al momento) o una respuesta 401 lista para devolver.
 */
export async function requireSession(): Promise<Session | Response> {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) return problem(401, "Inicia sesión para continuar");
  return { supabase: supabase as unknown as SupabaseClient, userId: user.id };
}

export const notFound = () => problem(404, "No encontrado");

/** Traduce los SQLSTATE propios de las funciones de la migración (EIxxx) a problem+json. */
export function fromDbError(err: { code?: string } | null, route: string, userId?: string): Response {
  switch (err?.code) {
    case "EI404":
      return notFound();
    case "EI409":
      return problem(409, "El archivo ya se recibió");
    case "EI410":
      return problem(410, "La subida caducó", "Vuelve a subir el archivo.");
    case "EI413":
      return problem(413, "Archivo demasiado grande", "El límite es 50 MB por archivo.");
    case "EI422":
      return problem(422, "Datos inválidos");
    case "EI429":
      return problem(429, "Espacio lleno", "Superas tu espacio de 1 GB. Borra material para subir más.");
    default:
      log("error", { event: "db_error", route, user_id: userId, error_code: err?.code ?? "unknown" });
      return problem(500, "Error interno");
  }
}

/** Lee un JSON del cuerpo sin lanzar. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
