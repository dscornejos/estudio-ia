import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ITEM_COLUMNS, itemJson, itemNames, type ItemDb } from "@/lib/generation/items";
import type { TechniqueItem, TechniqueTopic } from "./technique-material";

/** Suficiente para elegir bien una sesión sin mandar un curso entero al navegador. */
const MAX_ITEMS = 400;
const MAX_MOCK_ITEMS = 100;

export type TechniqueMaterial = {
  domain: string | null;
  topics: TechniqueTopic[];
  items: TechniqueItem[];
};

/**
 * Tarjetas y preguntas del curso (o de un tema) con su estado, para las técnicas. No gasta IA. Las
 * preguntas de simulacro solo entran si ya se respondieron: antes, se arruinaría el simulacro.
 */
export async function techniqueMaterial(sb: SupabaseClient, courseId: string, topicId?: string | null): Promise<TechniqueMaterial | { error: { code?: string } }> {
  // Las que citan el material se piden aparte: un mazo importado, más nuevo, no debe dejarlas fuera.
  const cardsOf = (cited: boolean) => {
    let q = sb.from("study_items").select(ITEM_COLUMNS).eq("course_id", courseId).eq("blocked", false).eq("in_mock", false).eq("type", "flashcard");
    q = cited ? q.not("source_quote", "is", null) : q.is("source_quote", null);
    return (topicId ? q.eq("topic_id", topicId) : q).order("created_at", { ascending: false }).order("id").limit(cited ? MAX_ITEMS : MAX_ITEMS / 4);
  };
  // Con una respuesta por pregunta basta para saber si ya la vio.
  const questionsOf = () => {
    const q = sb.from("study_items").select(`${ITEM_COLUMNS}, practice_answers(id)`).eq("course_id", courseId).eq("blocked", false).eq("in_mock", false).neq("type", "flashcard");
    return (topicId ? q.eq("topic_id", topicId) : q).order("created_at", { ascending: false }).order("id").limit(1, { referencedTable: "practice_answers" }).limit(MAX_ITEMS);
  };
  const answered = () => {
    const q = sb.from("study_items").select(`${ITEM_COLUMNS}, practice_answers!inner(id)`).eq("course_id", courseId).eq("blocked", false).eq("in_mock", true);
    return (topicId ? q.eq("topic_id", topicId) : q).order("created_at", { ascending: false }).limit(1, { referencedTable: "practice_answers" }).limit(MAX_MOCK_ITEMS);
  };
  // Tarjetas y preguntas por separado: muchas tarjetas nuevas no deben dejar fuera a las preguntas.
  const [cards, uncited, questions, mock, topics, strength, errors, plan, course] = await Promise.all([
    cardsOf(true),
    cardsOf(false),
    questionsOf(),
    answered(),
    sb.from("topics").select("id, name").eq("course_id", courseId).order("position").limit(100),
    sb.from("topic_strength").select("topic_id, strength").eq("course_id", courseId),
    sb.from("error_notebook").select("study_item_id").eq("course_id", courseId).lte("due_at", new Date().toISOString()).limit(200),
    sb.from("study_plans").select("domain").eq("course_id", courseId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("courses").select("subject_area").eq("id", courseId).maybeSingle(),
  ]);
  const error = [cards, uncited, questions, mock, topics, strength, errors, plan, course].find((r) => r.error)?.error;
  if (error) return { error };
  const rows = [...(cards.data ?? []), ...(uncited.data ?? []), ...(questions.data ?? []), ...(mock.data ?? [])] as unknown as (ItemDb & { practice_answers?: unknown[] })[];
  // Los archivos y temas de un curso son pocos: itemNames consulta solo los distintos.
  const names = await itemNames(sb, rows);
  // El calendario de las tarjetas elegidas, por lotes (los ids viajan en la URL).
  const ids = rows.filter((r) => r.type === "flashcard").map((r) => r.id);
  const sched = await Promise.all(
    Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) =>
      sb.from("card_schedule").select("study_item_id, due_at, interval_days, ease, last_grade").in("study_item_id", ids.slice(i * 100, (i + 1) * 100)),
    ),
  );
  const schedError = sched.find((r) => r.error)?.error;
  if (schedError) return { error: schedError };
  const schedule = new Map(sched.flatMap((r) => r.data ?? []).map((s) => [s.study_item_id as string, s]));
  const due = new Set((errors.data ?? []).map((e) => e.study_item_id as string));
  const by = new Map((strength.data ?? []).map((t) => [t.topic_id as string, Number(t.strength)]));
  const now = Date.now();
  return {
    domain: (plan.data?.domain as string | undefined) ?? (course.data?.subject_area as string | null) ?? null,
    topics: (topics.data ?? []).map((t) => ({ id: t.id as string, name: t.name as string, strength: by.get(t.id) ?? null })),
    items: rows.map((r) => {
      const s = schedule.get(r.id);
      return {
        ...itemJson(r, names.files),
        topic: r.topic_id ? (names.topics.get(r.topic_id) ?? null) : null,
        schedule: s ? { due: Date.parse(s.due_at) <= now, interval_days: s.interval_days, ease: Number(s.ease), last_grade: s.last_grade } : null,
        answered: !!r.practice_answers?.length,
        error_due: due.has(r.id),
      };
    }),
  };
}
