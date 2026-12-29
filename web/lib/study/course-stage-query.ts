import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { stageOf, type CourseStage } from "./course-stage";

/** Una sola lectura por petición: la usan el encabezado del curso y la sección. Si falla, no estorba. */
export const courseStage = cache(async (courseId: string): Promise<CourseStage> => {
  const sb = await createClient();
  const [uploads, items] = await Promise.all([
    sb.from("uploads").select("status").eq("course_id", courseId),
    sb.from("study_items").select("id", { count: "exact", head: true }).eq("course_id", courseId),
  ]);
  if (uploads.error || items.error) return "listo";
  return stageOf((uploads.data ?? []).map((u) => u.status as string), items.count ?? 0);
});
