import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * ¿Hay texto para estudiar? Un escaneo con todas las páginas por leer no sirve aún, aunque traiga el sello de la
 * app que lo hizo. La misma regla está en course_counts() (inicio).
 */
export const hasText = (u: { text_chars: number; pages: number | null; ocr_pages: number | null }) =>
  u.text_chars > 0 && !(u.pages !== null && u.pages > 0 && (u.ocr_pages ?? 0) >= u.pages);

/**
 * Estado de los archivos de unos cursos según sirvan para estudiar. Una foto o un escaneo queda «listo» antes de
 * leerse: hasta entonces no tiene texto y cuenta como en proceso, o como error si ya se intentó y no se entendió.
 */
export async function materialStatuses(sb: SupabaseClient, courseIds: string[]): Promise<{ course_id: string; status: string }[] | null> {
  const { data, error } = await sb.from("uploads").select("id, course_id, status, text_chars, pages, ocr_pages").in("course_id", courseIds);
  if (error) return null;
  const bare = data.filter((u) => u.status === "listo" && !hasText(u)).map((u) => u.id as string);
  const reading = bare.length ? await sb.from("jobs").select("upload_id").eq("kind", "ocr").in("upload_id", bare).in("status", ["pendiente", "en_curso"]) : null;
  if (reading?.error) return null;
  const active = new Set((reading?.data ?? []).map((j) => j.upload_id as string));
  return data.map((u) => ({ course_id: u.course_id as string, status: !bare.includes(u.id as string) ? (u.status as string) : active.has(u.id as string) ? "procesando" : "error" }));
}
