import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ITEM_COLUMNS, itemJson, type ItemDb } from "@/lib/generation/items";
import { orderDue } from "./learner/profile";
import { DEFAULT_PREFERENCES, PREFERENCE_COLUMNS, preferencesSchema, type StudyPreferences } from "./preferences";
import { daysUntil, suggest, weakestTopic, type TopicStrength, type Suggestion } from "./suggestions";
import { newToday } from "./pace";
import { dayStart } from "./today";
import { computeProgress, type CardRow, type MockAnswer, type Progress } from "./progress";

export type DueCard = ReturnType<typeof itemJson> & { due_at: string; reps: number; topic: string | null };

/** ¿La materia existe y es del usuario? (RLS oculta las ajenas). */
export async function courseExists(sb: SupabaseClient, courseId: string): Promise<boolean> {
  const { data } = await sb.from("courses").select("id").eq("id", courseId).maybeSingle();
  return !!data;
}

/** Preferencias de la cuenta (RLS); por defecto si no eligió o no se pudieron leer. */
export async function studyPreferences(sb: SupabaseClient): Promise<StudyPreferences> {
  const { data } = await sb.from("study_preferences").select(PREFERENCE_COLUMNS).maybeSingle();
  const parsed = preferencesSchema.safeParse(data);
  return parsed.success ? parsed.data : DEFAULT_PREFERENCES;
}

/** Siguientes pasos sugeridos para un curso, a partir de su progreso. */
export async function courseSuggestions(sb: SupabaseClient, courseId: string, p: Progress & { mocks: MockSummary[] }, path: Omit<Suggestion, "id">[] | null = null): Promise<Suggestion[]> {
  const [uploads, plan, course, strength] = await Promise.all([
    sb.from("uploads").select("kind").eq("course_id", courseId).eq("status", "listo").limit(500),
    sb.from("study_plans").select("id").eq("course_id", courseId).limit(1),
    sb.from("courses").select("exam_date").eq("id", courseId).maybeSingle(),
    sb.from("topic_strength").select("name, answers, measured, belief").eq("course_id", courseId),
  ]);
  // Sin estos datos se darían consejos falsos ("sube material"): mejor no sugerir nada.
  if (uploads.error || plan.error || course.error) return [];
  return suggest({
    hasMaterial: (uploads.data ?? []).length > 0,
    hasPlan: (plan.data ?? []).length > 0,
    hasPastExam: (uploads.data ?? []).some((u) => u.kind === "examen"),
    cards: p.totals.cards,
    due: p.totals.due,
    mocksTaken: p.mocks.length,
    // La misma medida que «Cómo aprendes»: así las dos páginas señalan el mismo tema.
    weakest: weakestTopic((strength.data ?? []).map((t) => ({ ...t, measured: t.measured === null ? null : Number(t.measured) })) as TopicStrength[]),
    daysToExam: daysUntil(course.data?.exam_date as string | null | undefined),
    path,
  });
}

/**
 * Tarjetas con repaso vencido (due_at ≤ ahora), las más atrasadas primero. Con practice, en cambio,
 * las menos afianzadas del curso aunque no toque repasarlas todavía. Con personal, entran primero las que
 * corren más riesgo de olvidarse y los temas salen alternados (orderDue). Con daily, la tanda es lo de hoy
 * (los repasos y las nuevas que caben en esa meta); ya cumplida, trae otra completa para quien quiera adelantar.
 */
export async function dueCards(sb: SupabaseClient, courseId: string, limit = 100, practice = false, personal = false, daily?: number): Promise<{ cards: DueCard[]; total: number; /** Nunca vistas que no entran en esta tanda. */ freshLeft: number; /** Lo de hoy ya está hecho: la tanda es para adelantar. */ ahead?: boolean } | { error: { code?: string } }> {
  const nowIso = new Date().toISOString();
  const base = () => sb.from("card_schedule").select("study_item_id, topic_id, due_at, interval_days, ease, reps, last_reviewed_at", { count: "exact" }).eq("course_id", courseId);
  const doneToday = daily === undefined || practice ? null : sb.from("card_schedule").select("study_item_id", { count: "exact", head: true }).gte("last_reviewed_at", dayStart()).then((x) => x);
  const size = personal && !practice ? Math.max(limit, 500) : limit;
  // Lo ya repasado y vencido va antes que lo nunca visto: un mazo recién importado no puede dejarlo fuera.
  // Con la fuerza por tema a la vez: sin ella se ordena igual, por atraso y dificultad.
  const [strength, ...found] = await Promise.all([
    personal && !practice ? sb.from("topic_strength").select("topic_id, strength").eq("course_id", courseId) : null,
    ...(practice
      ? [base().order("interval_days", { ascending: true }).order("ease", { ascending: true }).order("study_item_id").limit(size)]
      : [base().not("last_reviewed_at", "is", null), base().is("last_reviewed_at", null)].map((q) =>
          q.lte("due_at", nowIso).order("due_at", { ascending: true }).order("study_item_id").limit(size),
        )),
  ]);
  let ahead = false;
  const error = found.find((f) => f.error)?.error;
  if (error) return { error };
  if (doneToday && daily !== undefined) {
    const done = await doneToday;
    if (done.error) return { error: done.error };
    const reviews = found[0].count ?? 0;
    const today = reviews + newToday({ daily, done: done.count ?? 0, reviews, fresh: found[1].count ?? 0 });
    if (today > 0) limit = Math.min(limit, today);
    else ahead = true;
  }
  const count = found.reduce((n, f) => n + (f.count ?? 0), 0);
  let rows = found.flatMap((f) => f.data ?? []);
  // Sin personalizar, el cupo se llena en ese orden; personalizando, orderDue elige entre todas.
  if (!(personal && !practice)) rows = rows.slice(0, limit);
  if (personal && !practice && rows.length > 1) {
    const by = new Map((strength?.data ?? []).filter((s) => s.strength !== null).map((s) => [s.topic_id as string, Number(s.strength)]));
    rows = orderDue(rows.map((r) => ({ ...r, ease: Number(r.ease) })), by, limit);
  }
  rows = rows.slice(0, limit);
  if (rows.length === 0) return { cards: [], total: count, freshLeft: 0 };
  const { data: items, error: e2 } = await sb.from("study_items").select(ITEM_COLUMNS).in("id", rows.map((r) => r.study_item_id));
  if (e2) return { error: e2 };
  const byId = new Map(((items ?? []) as ItemDb[]).map((i) => [i.id, i]));
  const uploadIds = [...new Set([...byId.values()].map((i) => i.source_upload_id).filter((v): v is string => !!v))];
  const topicIds = [...new Set([...byId.values()].map((i) => i.topic_id).filter((v): v is string => !!v))];
  const [ups, ts] = await Promise.all([
    uploadIds.length ? sb.from("uploads").select("id, file_name").in("id", uploadIds) : null,
    topicIds.length ? sb.from("topics").select("id, name").in("id", topicIds) : null,
  ]);
  const names = new Map((ups?.data ?? []).map((u) => [u.id as string, u.file_name as string]));
  const topicNames = new Map((ts?.data ?? []).map((t) => [t.id as string, t.name as string]));
  const cards: DueCard[] = [];
  for (const r of rows) {
    const it = byId.get(r.study_item_id);
    if (it) cards.push({ ...itemJson(it, names), due_at: r.due_at, reps: r.reps, topic: it.topic_id ? (topicNames.get(it.topic_id) ?? null) : null });
  }
  const freshLeft = practice ? 0 : (found[1].count ?? 0) - rows.filter((r) => !r.last_reviewed_at).length;
  return { cards, total: count, freshLeft, ahead };
}

/** Todas las filas de una consulta: la API devuelve como máximo 1000 por petición aunque se pidan más. */
async function allRows<T>(
  query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { code?: string } | null }>,
): Promise<{ data: T[]; error: { code?: string } | null }> {
  const data: T[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await query(from, from + 999);
    if (page.error) return { data, error: page.error };
    data.push(...((page.data ?? []) as T[]));
    if ((page.data ?? []).length < 1000) return { data, error: null };
  }
}

/** Dominio por tema (tarjetas + simulacros) y próximos repasos. */
export async function courseProgress(sb: SupabaseClient, courseId: string): Promise<(Progress & { mocks: MockSummary[]; daily: number }) | { error: { code?: string } }> {
  const [sched, topics, exams, prefs, done] = await Promise.all([
    allRows<CardRow>((from, to) =>
      sb.from("card_schedule").select("topic_id, due_at, interval_days, reps, last_reviewed_at").eq("course_id", courseId).order("study_item_id").range(from, to),
    ),
    sb.from("topics").select("id, name").eq("course_id", courseId),
    sb.from("mock_exams").select("id, title, based_on:blueprint->>based_on").eq("course_id", courseId),
    studyPreferences(sb),
    // La meta diaria es de la cuenta: cuenta lo repasado hoy en todos los cursos.
    sb.from("card_schedule").select("study_item_id", { count: "exact", head: true }).gte("last_reviewed_at", dayStart()),
  ]);
  const err = sched.error ?? topics.error ?? exams.error ?? done.error;
  if (err) return { error: err };

  const examIds = (exams.data ?? []).map((e) => e.id);
  const answers: MockAnswer[] = [];
  const mocks: MockSummary[] = [];
  if (examIds.length) {
    const { data: attempts, error } = await sb
      .from("mock_attempts")
      .select("id, mock_exam_id, grading, score, max_score, submitted_at, late")
      .in("mock_exam_id", examIds)
      .not("submitted_at", "is", null)
      .order("submitted_at", { ascending: false })
      .limit(200);
    if (error) return { error };
    const itemIds = new Set<string>();
    for (const a of attempts ?? []) for (const k of Object.keys((a.grading ?? {}) as object)) itemIds.add(k);
    const topicOf = new Map<string, string | null>();
    if (itemIds.size) {
      // Los ids viajan en la URL: por lotes, para no pasar el largo máximo cuando hay muchos simulacros.
      const ids = [...itemIds];
      const batches = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, (i + 1) * 100));
      const found = await Promise.all(batches.map((b) => sb.from("study_items").select("id, topic_id").in("id", b)));
      for (const r of found) {
        if (r.error) return { error: r.error };
        for (const i of r.data ?? []) topicOf.set(i.id, i.topic_id);
      }
    }
    const titles = new Map((exams.data ?? []).map((e) => [e.id, e.title]));
    type AttemptRow = { id: string; mock_exam_id: string; score: number | string | null; max_score: number | string | null; submitted_at: string };
    const mockSummary = (a: AttemptRow): MockSummary => ({
      attempt_id: a.id,
      mock_exam_id: a.mock_exam_id,
      title: titles.get(a.mock_exam_id) ?? "Simulacro",
      score: a.score === null ? null : Number(a.score),
      max_score: a.max_score === null ? null : Number(a.max_score),
      submitted_at: a.submitted_at,
    });
    // El dominio cuenta solo el primer intento a tiempo de cada simulacro: repetirlo ya conociendo las
    // respuestas inflaría el resultado. La lista de intentos recientes sí los muestra todos.
    // Tampoco cuentan los armados con preguntas ya vistas (based_on = bank).
    const seenBefore = new Set((exams.data ?? []).filter((e) => e.based_on === "bank").map((e) => e.id));
    const firstOnTime = new Map<string, string>();
    for (const a of [...(attempts ?? [])].reverse()) {
      if (!a.late && !seenBefore.has(a.mock_exam_id) && !firstOnTime.has(a.mock_exam_id)) firstOnTime.set(a.mock_exam_id, a.id);
    }
    for (const a of attempts ?? []) {
      if (firstOnTime.get(a.mock_exam_id) !== a.id) {
        if (mocks.length < 5) mocks.push(mockSummary(a));
        continue;
      }
      for (const [itemId, g] of Object.entries((a.grading ?? {}) as Record<string, { correct: boolean | null }>)) {
        // Solo cuenta lo corregido por el sistema; abiertas y ejercicios (correct null) se autoevalúan.
        if (typeof g?.correct === "boolean") answers.push({ topic_id: topicOf.get(itemId) ?? null, correct: g.correct });
      }
      if (mocks.length < 5) mocks.push(mockSummary(a));
    }
  }
  const progress = computeProgress({ cards: sched.data, answers, topics: topics.data ?? [], pace: { daily: prefs.daily_cards, done: done.count ?? 0 } });
  return { ...progress, mocks, daily: prefs.daily_cards };
}

export type MockSummary = {
  attempt_id: string;
  mock_exam_id: string;
  title: string;
  score: number | null;
  max_score: number | null;
  submitted_at: string;
};
