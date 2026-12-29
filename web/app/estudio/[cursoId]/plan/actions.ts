"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { log } from "@/lib/log";
import { stripInvisible, wellFormed } from "@/lib/text/invisible";
import { sessionOrRedirect } from "../../session";

export type ActionResult = { error?: string };
const FAILED: ActionResult = { error: "No pudimos guardar el cambio. Inténtalo de nuevo." };

const timeSchema = z.object({
  courseId: z.uuid(),
  minutes: z.number().int().min(10).max(480),
  days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
});

/** Cuánto tiempo y qué días tiene para preparar el examen. */
export async function saveStudyTime(input: z.input<typeof timeSchema>): Promise<ActionResult> {
  const parsed = timeSchema.safeParse(input);
  if (!parsed.success) return { error: "Elige al menos un día de estudio." };
  const { courseId, minutes, days } = parsed.data;
  const sb = await sessionOrRedirect();
  const { data, error } = await sb.from("courses").update({ exam_minutes: minutes, exam_days: [...new Set(days)].sort() }).eq("id", courseId).select("id").maybeSingle();
  if (error || !data) {
    if (error) log("error", { event: "exam_time_failed", error_code: error.code });
    return FAILED;
  }
  revalidatePath("/estudio", "layout");
  return {};
}

const closeSchema = z
  .object({
    courseId: z.uuid(),
    feeling: z.enum(["mejor", "esperado", "peor"]),
    score: z.number().min(0).max(9999).nullable(),
    max: z.number().positive().max(9999).nullable(),
    note: z.string().max(1000).transform((t) => stripInvisible(wellFormed(t))),
    hard: z.array(z.uuid()).max(100),
  })
  .refine((v) => v.score === null || (v.max !== null && v.score <= v.max));

/** Cierra el examen: cómo fue y qué temas costaron (quedan marcados como flojos). */
export async function closeExam(input: z.input<typeof closeSchema>): Promise<ActionResult> {
  const parsed = closeSchema.safeParse(input);
  if (!parsed.success) return { error: "Revisa la nota: no puede ser mayor que el máximo." };
  const v = parsed.data;
  const sb = await sessionOrRedirect();
  const { error } = await sb.rpc("close_exam", { p_course_id: v.courseId, p_feeling: v.feeling, p_score: v.score, p_max: v.score === null ? null : v.max, p_note: v.note, p_hard: v.hard });
  if (error) {
    log("error", { event: "exam_close_failed", error_code: error.code });
    return FAILED;
  }
  revalidatePath("/estudio", "layout");
  return {};
}
