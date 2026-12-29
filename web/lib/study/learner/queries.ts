import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ITEM_COLUMNS, itemJson, type ItemDb } from "@/lib/generation/items";
import { log } from "@/lib/log";
import { countMaterial, type TechniqueItem } from "../technique-material";
import type { TechniqueCounts } from "../techniques";
import { buildProfile, type Bucket, type LearnerEvent, type MemoryRow, type Profile, type StrengthRow } from "./profile";
import { recommendTechniques, techniqueGains, type Recommendation, type TechniqueSession } from "./recommend";

export type LearnerSettings = { adapt_intervals: boolean; adapt_practice: boolean; adapt_session: boolean; best_time: Bucket | null; learn_since: string | null };
export const DEFAULT_SETTINGS: LearnerSettings = { adapt_intervals: true, adapt_practice: true, adapt_session: true, best_time: null, learn_since: null };

const EVENT_COLUMNS = "course_id, topic_id, kind, score, at, confidence, cause, difficulty";
const PAGE = 1000; // tope de filas por respuesta de PostgREST
const MAX_PAGES = 4;

/** Ajustes del perfil (RLS); los de por defecto si nunca los tocó. null si no se pudieron leer. */
export async function learnerSettings(sb: SupabaseClient): Promise<LearnerSettings | null> {
  const { data, error } = await sb.from("learner_settings").select("adapt_intervals, adapt_practice, adapt_session, best_time, learn_since").maybeSingle();
  if (error) return null;
  return (data as LearnerSettings | null) ?? DEFAULT_SETTINGS;
}

/** Lo respondido en los últimos 180 días, hasta 4000 respuestas, de lo más nuevo a lo más antiguo. */
export async function learnerEvents(sb: SupabaseClient, courseId?: string): Promise<LearnerEvent[] | null> {
  const since = new Date(Date.now() - 180 * 86_400_000).toISOString();
  const out: LearnerEvent[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const all = sb.from("learner_events").select(EVENT_COLUMNS).gte("at", since);
    const { data, error } = await (courseId ? all.eq("course_id", courseId) : all)
      .order("at", { ascending: false })
      .order("study_item_id")
      .range(page * PAGE, (page + 1) * PAGE - 1);
    if (error) return null;
    out.push(...((data ?? []) as LearnerEvent[]).map((e) => ({ ...e, score: Number(e.score) })));
    if ((data ?? []).length < PAGE) break;
  }
  return out;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export type CourseProfile = { profile: Profile; settings: LearnerSettings; events: LearnerEvent[] };

/** Perfil del estudiante en una materia. null si algo no se pudo leer: mejor nada que un perfil a medias. */
export async function courseProfile(sb: SupabaseClient, courseId: string): Promise<CourseProfile | null> {
  const [settings, recent, topics, strength, memory] = await Promise.all([
    learnerSettings(sb),
    learnerEvents(sb),
    sb.from("topics").select("id, name").eq("course_id", courseId).order("position").limit(100),
    sb.from("topic_strength").select("topic_id, name, strength, answers, measured, belief").eq("course_id", courseId),
    sb.rpc("learner_memory", { p_course_id: courseId }),
  ]);
  const error = topics.error ?? strength.error ?? memory.error;
  if (!settings || !recent || error) {
    log("error", { event: "learner_profile_failed", error_code: error?.code ?? "unknown" });
    return null;
  }
  // Si otras materias llenaron el tope, las respuestas de esta se piden aparte.
  let events = recent;
  if (recent.length >= PAGE * MAX_PAGES) {
    const own = await learnerEvents(sb, courseId);
    if (!own) return null;
    events = [...own, ...recent.filter((e) => e.course_id !== courseId)].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }
  const profile = buildProfile(courseId, {
    events,
    topics: topics.data ?? [],
    strength: (strength.data ?? []).map((s) => ({ ...s, strength: num(s.strength), measured: num(s.measured) })) as StrengthRow[],
    memory: ((memory.data ?? []) as MemoryRow[]).map((m) => ({ ...m, factor: Number(m.factor) })),
  });
  return { profile, settings, events };
}

export type CourseMaterial = { all: TechniqueCounts; byTopic: Map<string, TechniqueCounts> };
const MATERIAL_ITEMS = 300;

/**
 * Lo ya generado en el curso que sirve para las técnicas, en total y por tema, contado igual que en la
 * página de cada técnica: así no se recomienda una que luego sale vacía. null si falla.
 */
export async function courseMaterial(sb: SupabaseClient, courseId: string): Promise<CourseMaterial | null> {
  const items = () => sb.from("study_items").select(ITEM_COLUMNS).eq("course_id", courseId).eq("blocked", false).eq("in_mock", false).order("created_at", { ascending: false }).order("id").limit(MATERIAL_ITEMS);
  // Las tarjetas con cita aparte, como en la página de cada técnica: las importadas no las desplazan.
  const res = await Promise.all([
    items().eq("type", "flashcard").not("source_quote", "is", null),
    items().eq("type", "flashcard").is("source_quote", null),
    items().neq("type", "flashcard"),
  ]);
  if (res.some((r) => r.error)) return null;
  const all = res.flatMap((r) => (r.data ?? []) as unknown as ItemDb[]).map((r) => ({ ...itemJson(r, new Map()), topic: null, schedule: null, answered: false, error_due: false }) as TechniqueItem);
  const topics = [...new Set(all.map((i) => i.topic_id).filter((t): t is string => !!t))];
  return { all: countMaterial(all), byTopic: new Map(topics.map((t) => [t, countMaterial(all.filter((i) => i.topic_id === t))])) };
}

/** Recomendaciones a partir de un perfil ya cargado. [] si lo apagó o faltan datos. */
export async function recommendationsFor(sb: SupabaseClient, courseId: string, p: CourseProfile, material?: CourseMaterial | null): Promise<Recommendation[]> {
  if (!p.settings.adapt_practice) return [];
  const [found, plan, course, sessions] = await Promise.all([
    material === undefined ? courseMaterial(sb, courseId) : material,
    sb.from("study_plans").select("domain").eq("course_id", courseId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("courses").select("subject_area").eq("id", courseId).maybeSingle(),
    sb.from("technique_sessions").select("technique, topic_id, created_at").order("created_at", { ascending: false }).limit(300),
  ]);
  if (!found) return [];
  return recommendTechniques({
    profile: p.profile,
    domain: plan.data?.domain ?? course.data?.subject_area,
    counts: found.all,
    byTopic: found.byTopic,
    gains: techniqueGains((sessions.data ?? []) as TechniqueSession[], p.events),
  });
}

/** Técnicas que convienen ahora en la materia, de mayor a menor. [] si no hay datos suficientes. */
export async function courseRecommendations(sb: SupabaseClient, courseId: string): Promise<Recommendation[]> {
  const p = await courseProfile(sb, courseId);
  return p ? recommendationsFor(sb, courseId, p) : [];
}
