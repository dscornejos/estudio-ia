import "server-only";
import { cache } from "react";
import { courseMaterial, courseProfile } from "@/lib/study/learner/queries";
import { examResults, loadExamPath } from "@/lib/study/exam/queries";
import { courseProgress } from "@/lib/study/queries";
import { daysUntil } from "@/lib/study/suggestions";
import { sessionOrRedirect } from "../../session";

/** Lo del examen y la semana, leído una sola vez por petición: lo usan las dos partes de la página. */
export const planData = cache(async (courseId: string) => {
  const sb = await sessionOrRedirect();
  const [course, results, profile, progress, material] = await Promise.all([
    sb.from("courses").select("exam_date").eq("id", courseId).maybeSingle(),
    examResults(sb, [courseId]),
    courseProfile(sb, courseId),
    courseProgress(sb, courseId),
    courseMaterial(sb, courseId),
  ]);
  const date = (course.data?.exam_date ?? null) as string | null;
  const days = daysUntil(date);
  const closed = !!date && !!results?.some((r) => r.exam_date === date);
  const cards = "error" in progress ? null : progress.totals.cards;
  const loaded = days !== null && !closed && cards !== null ? await loadExamPath(sb, courseId, { dailyCards: "error" in progress ? 0 : progress.daily, hasCards: cards > 0, profile, material }) : null;
  return { sb, date, days, closed, results, profile, progress, material, loaded };
});
