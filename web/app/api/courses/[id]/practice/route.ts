import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";
import { practiceLevel, type LearnerEvent } from "@/lib/study/learner/profile";
import { learnerSettings } from "@/lib/study/learner/queries";
import { courseExists, studyPreferences } from "@/lib/study/queries";

const ROUTE = "/api/courses/[id]/practice";
type Ctx = { params: Promise<{ id: string }> };

/**
 * Resumen para elegir qué practicar, sin gastar IA: temas del curso con su fuerza (0-1, null sin datos),
 * cuántos errores hay por repasar, cuántos tocan ya, si hay un examen pasado que imitar, cuántas preguntas sueltas hay ya y qué dificultad le
 * conviene.
 */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id) || !(await courseExists(s.supabase, id))) return notFound();
  const count = { count: "exact", head: true } as const;
  const [topics, strength, errors, due, exams, questions, settings, prefs, last] = await Promise.all([
    s.supabase.from("topics").select("id, name").eq("course_id", id).order("position").limit(100),
    s.supabase.from("topic_strength").select("topic_id, strength, answers").eq("course_id", id),
    s.supabase.from("error_notebook").select("study_item_id", count).eq("course_id", id),
    s.supabase.from("error_notebook").select("study_item_id", count).eq("course_id", id).lte("due_at", new Date().toISOString()),
    s.supabase.from("uploads").select("id", count).eq("course_id", id).eq("kind", "examen").eq("status", "listo"),
    s.supabase.from("study_items").select("id", count).eq("course_id", id).neq("type", "flashcard").eq("in_mock", false).eq("blocked", false),
    learnerSettings(s.supabase),
    studyPreferences(s.supabase),
    s.supabase.from("learner_events").select("kind, score, at, difficulty").eq("course_id", id).in("kind", ["practica", "simulacro"]).order("at", { ascending: false }).limit(20),
  ]);
  const error = topics.error ?? strength.error ?? errors.error ?? due.error ?? exams.error ?? questions.error;
  if (error) return fromDbError(error, ROUTE, s.userId);
  // Si eligió una dificultad en su cuenta, manda la suya.
  const level = settings?.adapt_practice && prefs.difficulty === "automatico"
    ? practiceLevel(((last.data ?? []) as LearnerEvent[]).map((e) => ({ ...e, score: Number(e.score) })))
    : null;
  const by = new Map((strength.data ?? []).map((t) => [t.topic_id as string, t]));
  return Response.json({
    topics: (topics.data ?? []).map((t) => {
      const v = by.get(t.id);
      return { id: t.id, name: t.name, strength: v && v.strength !== null ? Number(v.strength) : null, answers: v?.answers ?? 0 };
    }),
    errors: { total: errors.count ?? 0, due: due.count ?? 0 },
    has_past_exam: (exams.count ?? 0) > 0,
    questions: questions.count ?? 0,
    level: level?.known ? level.value : null,
  });
}
