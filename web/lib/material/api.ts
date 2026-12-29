import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { problem } from "@/lib/http/problem";
import { log } from "@/lib/log";
import { parseCleanJson } from "@/lib/text/invisible";
import { authUnavailable, createClient, currentUser } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID.test(v);

export const UPLOAD_COLUMNS = "id, course_id, file_name, kind, status, error_code, bytes, pages, ocr_pages, text_chars, mime, created_at, processed_at";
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

/**
 * Como requireSession, pero si Auth no contesta responde 503 y no 401: un 401 hace que el dispositivo borre
 * las tarjetas guardadas para estudiar sin conexión.
 */
export async function requireDeviceSession(): Promise<Session | Response> {
  const s = await requireSession();
  return s instanceof Response && (await authUnavailable()) ? problem(503, "No pudimos comprobar tu sesión") : s;
}

export const notFound = () => problem(404, "No encontrado");

/**
 * La base no admite el valor: carácter imposible, número o fecha fuera de rango, formato, tamaño (check). Es un dato de quien
 * llama, no un fallo nuestro. El resto de la clase 22 (división por cero, por ejemplo) sí sería un error propio.
 */
const BAD_VALUE = new Set(["22P02", "22P05", "22003", "22007", "22008", "22021", "23514"]);

/** Traduce los SQLSTATE propios de las funciones de la migración (EIxxx) a problem+json. */
export function fromDbError(err: { code?: string } | null, route: string, userId?: string): Response {
  if (err?.code && BAD_VALUE.has(err.code)) {
    log("warn", { event: "db_bad_value", route, user_id: userId, error_code: err.code });
    return problem(422, "Datos inválidos");
  }
  switch (err?.code) {
    case "EI401":
      return problem(401, "Inicia sesión para continuar");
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
    case "EI423":
      return problem(409, "Ya hay algo en marcha", "Espera a que termine e inténtalo de nuevo.");
    case "EI429":
      return problem(429, "Espacio lleno", "Superas tu espacio de 1 GB. Borra material para subir más.");
    case "EI431":
      return problem(429, "Demasiados archivos a la vez", "Espera a que terminen de procesarse algunos y sube el resto.");
    case "EI432":
      return problem(429, "Llegaste al máximo de tu cuenta", "Borra lo que ya no uses para agregar más.");
    case "EI433":
      return problem(429, "Llegaste al máximo por hoy", "Mañana podrás seguir. Lo que ya guardaste no se pierde.");
    default:
      log("error", { event: "db_error", route, user_id: userId, error_code: err?.code ?? "unknown" });
      return problem(500, "Error interno");
  }
}

/** Tope del cuerpo de una petición: la más grande (respuestas de un simulacro) no pasa de 1 MB en uso normal. */
const MAX_BODY_BYTES = 1024 * 1024;

/** Lee un JSON del cuerpo sin lanzar y con los textos limpios (parseCleanJson). Un cuerpo que pasa del tope se corta sin terminar de leerlo. */
export async function readJson(request: Request): Promise<unknown> {
  if (!request.body) return undefined;
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return undefined;
      }
      parts.push(value);
    }
    return parseCleanJson(Buffer.concat(parts).toString("utf8"));
  } catch {
    return undefined;
  }
}
