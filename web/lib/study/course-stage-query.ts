import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { stageOf, type CourseStage } from "./course-stage";

const OWN = "(propio,importado)";
const head = { count: "exact" as const, head: true };

/** cards: tiene tarjetas propias o importadas, así que se puede repasar aunque no haya material. */
export type CourseState = { stage: CourseStage; cards: boolean };

/** Una sola lectura por petición: la usan el encabezado del curso y la sección. Si falla, no estorba. */
export const courseStage = cache(async (courseId: string): Promise<CourseState> => {
  await connection(); // la sesión mira la hora: al prerenderizar un enlace, Next lo registra como error
  const sb = await createClient();
  const [uploads, made, plans, own] = await Promise.all([
    sb.from("uploads").select("status").eq("course_id", courseId),
    sb.from("study_items").select("id", head).eq("course_id", courseId).not("origin", "in", OWN),
    sb.from("study_plans").select("id", head).eq("course_id", courseId),
    sb.from("study_items").select("id", head).eq("course_id", courseId).in("origin", ["propio", "importado"]),
  ]);
  if (uploads.error || made.error || plans.error || own.error) return { stage: "listo", cards: false };
  return { stage: stageOf((uploads.data ?? []).map((u) => u.status as string), (made.count ?? 0) + (plans.count ?? 0)), cards: (own.count ?? 0) > 0 };
});
