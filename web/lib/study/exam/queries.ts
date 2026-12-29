import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "@/lib/log";
import { courseMaterial, courseProfile, recommendationsFor, type CourseMaterial, type CourseProfile } from "../learner/queries";
import { daysUntil } from "../suggestions";
import { dayKey } from "../today";
import { activityFor, type ActivityContext } from "./activity";
import { examPath, type ExamPath, type PathTask, type PathTopic } from "./path";

type ExamState = {
  exam_date: string | null;
  minutes: number;
  days: number[];
  since: string | null;
  closed: boolean;
  questions: number;
  topics: PathTopic[];
  techniques_today: string[];
  mock_days: string[];
  active_days: string[];
};

export type LoadedPath = {
  path: ExamPath;
  examDays: number;
  settings: { minutes: number; days: number[] };
  activity: (t: PathTask) => ReturnType<typeof activityFor>;
};

/**
 * El camino al examen de un curso, listo para mostrar. null si no hay fecha por delante, si el examen ya se cerró, si el estudiante
 * apagó los planes a su medida o si algo no se pudo leer: la pantalla muestra entonces lo de siempre.
 */
export async function loadExamPath(sb: SupabaseClient, courseId: string, input: { dailyCards: number; hasCards: boolean; profile?: CourseProfile | null; material?: CourseMaterial | null }): Promise<LoadedPath | null> {
  const [state, profile, material, plan, course] = await Promise.all([
    sb.rpc("exam_state", { p_course_id: courseId }),
    input.profile === undefined ? courseProfile(sb, courseId) : input.profile,
    input.material === undefined ? courseMaterial(sb, courseId) : input.material,
    sb.from("study_plans").select("domain").eq("course_id", courseId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("courses").select("subject_area").eq("id", courseId).maybeSingle(),
  ]);
  if (state.error) log("error", { event: "exam_state_failed", error_code: state.error.code });
  const s = state.data as ExamState | null;
  const examDays = daysUntil(s?.exam_date);
  if (state.error || !s || s.closed || examDays === null || !profile?.settings.adapt_session) return null;
  const today = dayKey(new Date());
  const offset = (day: string) => Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  const topics = s.topics.map((t) => ({ ...t, measured: t.measured === null ? null : Number(t.measured) }));
  const path = examPath({
    examDays,
    weekday: new Date(`${today}T12:00:00Z`).getUTCDay() || 7,
    studyDays: s.days,
    minutes: s.minutes,
    dailyCards: input.hasCards ? input.dailyCards : 0,
    topics,
    questions: s.questions,
    sinceDays: s.since ? Math.max(0, -offset(s.since)) : 0,
    mockDays: s.mock_days.map(offset),
    activeDays: s.active_days.map(offset),
    techniquesToday: s.techniques_today,
  });
  const context: ActivityContext = {
    courseId,
    domain: (plan.data?.domain ?? course.data?.subject_area) as string | null | undefined,
    recommendations: await recommendationsFor(sb, courseId, profile, material),
    byTopic: material?.byTopic,
    topics,
  };
  return { path, examDays, settings: { minutes: s.minutes, days: s.days }, activity: (t) => activityFor(t, context) };
}

export type ExamResult = { course_id: string; exam_date: string; feeling: "mejor" | "esperado" | "peor"; score: number | null; max_score: number | null; note: string; hard_topics: string[] };

/** Exámenes ya cerrados, del más reciente al más antiguo. null si no se pudo leer. */
export async function examResults(sb: SupabaseClient, courseIds: string[]): Promise<ExamResult[] | null> {
  if (courseIds.length === 0) return [];
  const { data, error } = await sb.from("exam_results").select("course_id, exam_date, feeling, score, max_score, note, hard_topics").in("course_id", courseIds).order("exam_date", { ascending: false }).limit(50);
  if (error) return null;
  return (data ?? []).map((r) => ({ ...r, score: r.score === null ? null : Number(r.score), max_score: r.max_score === null ? null : Number(r.max_score) })) as ExamResult[];
}
