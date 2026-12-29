/**
 * Puerto de generación sobre Supabase con la clave de servicio (solo el worker). Como la clave
 * salta RLS, cada consulta filtra por owner_id y course_id del trabajo.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { UsageSink } from "../llm/metered";
import { LlmError, type LlmUsage } from "../llm/types";
import { toCoreKind, type UploadKind } from "../material/kinds";
import { learnerHint } from "../study/learner/hint";
import { DEFAULT_PREFERENCES, PREFERENCE_COLUMNS, preferencesSchema } from "../study/preferences";
import { stripInvisible } from "../text/invisible";
import { newTopics, topicKey } from "../study/core/topics";
import type { StudyPlan } from "../study/core/pipeline";
import { DbError, type GenerationJob, type GenerationPort, type ItemRow, type JobResult, type MaterialPage, type SavedPlan } from "./run";
import { wellFormed } from "../text/invisible";

const PAGE_SIZE = 1000;
/** Por debajo de esta fuerza (0-1) un tema se considera flojo; igual que create_bank_mock(). */
const WEAK_STRENGTH = 0.7;
const MAX_WEAK_TOPICS = 8;

/** Lee todas las filas de una consulta paginada (PostgREST devuelve como máximo 1000). */
async function all<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await query(from, from + PAGE_SIZE - 1);
    if (error) throw new DbError("db");
    out.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return out;
  }
}

/** Crea los temas que falten y devuelve clave → id. Sin temas se guarda igual: son una ayuda, no un requisito. */
async function resolveTopics(db: SupabaseClient, job: GenerationJob, names: string[]): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  const { data: current, error } = await db.from("topics").select("id, name").eq("owner_id", job.owner_id).eq("course_id", job.course_id);
  if (error) return ids;
  for (const t of current ?? []) ids.set(topicKey(t.name), t.id);
  const missing = newTopics(names, (current ?? []).map((t) => t.name as string));
  if (missing.length) {
    const { data } = await db
      .from("topics")
      .insert(missing.map((name, i) => ({ owner_id: job.owner_id, course_id: job.course_id, name, position: (current ?? []).length + i })))
      .select("id, name");
    for (const t of data ?? []) ids.set(topicKey(t.name), t.id);
  }
  return ids;
}

function itemRecords(job: GenerationJob, items: ItemRow[], topics: Map<string, string>, model: string) {
  return items.map(({ topic_name, ...it }) => ({
    ...it,
    topic_id: it.topic_id ?? topics.get(topicKey(topic_name)) ?? null,
    owner_id: job.owner_id,
    course_id: job.course_id,
    job_id: job.id,
    model: model.slice(0, 100),
  }));
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function generationPort(db: SupabaseClient): GenerationPort {
  return {
    async loadPages(ownerId, courseId, topicId) {
      const { data: uploads, error } = await db
        .from("uploads")
        .select("id, kind")
        .eq("owner_id", ownerId)
        .eq("course_id", courseId)
        .eq("status", "listo");
      if (error) throw new DbError("db");
      if (!uploads?.length) return [];
      const ids = uploads.map((u) => u.id as string);
      const kinds = new Map(uploads.map((u) => [u.id as string, toCoreKind(u.kind as UploadKind)]));

      const chunks = await all<{ id: string; upload_id: string; page_start: number; page_end: number; topic_id: string | null; content: string }>(
        (from, to) =>
          db
            .from("chunks")
            .select("id, upload_id, page_start, page_end, topic_id, content")
            .eq("owner_id", ownerId)
            .in("upload_id", ids)
            .order("upload_id")
            .order("chunk_index")
            .range(from, to),
      );
      const texts = await all<{ upload_id: string; page: number; content: string }>((from, to) =>
        db
          .from("upload_texts")
          .select("upload_id, page, content")
          .eq("owner_id", ownerId)
          .in("upload_id", ids)
          .order("upload_id")
          .order("page")
          .range(from, to),
      );

      // Material procesado antes de que la ingesta quitara los caracteres invisibles. Se limpian igual texto y
      // trozos para que la cita del modelo siga encontrándose en ambos.
      for (const c of chunks) c.content = stripInvisible(c.content);
      const pages: MaterialPage[] = [];
      for (const t of texts) {
        const covering = chunks.filter((c) => c.upload_id === t.upload_id && c.page_start <= t.page && t.page <= c.page_end);
        if (topicId && !covering.some((c) => c.topic_id === topicId)) continue;
        pages.push({
          sourceId: t.upload_id,
          kind: kinds.get(t.upload_id) ?? "notes",
          page: t.page,
          text: stripInvisible(t.content),
          chunks: covering.map((c) => ({ id: c.id, page_start: c.page_start, page_end: c.page_end, content: c.content, topic_id: c.topic_id })),
        });
      }
      return pages;
    },

    async latestPlan(ownerId, courseId): Promise<SavedPlan | null> {
      const { data, error } = await db
        .from("study_plans")
        .select("subject, domain, level, confidence, rationale, methods")
        .eq("owner_id", ownerId)
        .eq("course_id", courseId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new DbError("db");
      if (!data) return null;
      const { methods, ...plan } = data as typeof data & { methods: { topics?: unknown; focus?: unknown } | null };
      return { ...plan, confidence: Number(plan.confidence), topics: strings(methods?.topics), focus: strings(methods?.focus) };
    },

    async topicNames(ownerId, courseId) {
      const { data, error } = await db.from("topics").select("name").eq("owner_id", ownerId).eq("course_id", courseId).order("position").limit(100);
      if (error) throw new DbError("db");
      return (data ?? []).map((t) => t.name as string);
    },

    async preferences(ownerId, courseId) {
      const [{ data, error }, hint] = await Promise.all([
        db.from("study_preferences").select(PREFERENCE_COLUMNS).eq("owner_id", ownerId).maybeSingle(),
        learnerHint(db, ownerId, courseId),
      ]);
      if (error) throw new DbError("db");
      const parsed = preferencesSchema.safeParse(data);
      if (!parsed.success && !hint) return null;
      return { ...(parsed.success ? parsed.data : DEFAULT_PREFERENCES), hint };
    },

    async savePlan(job: GenerationJob, plan: StudyPlan, model: string) {
      const { data, error } = await db
        .from("study_plans")
        .insert({
          owner_id: job.owner_id,
          course_id: job.course_id,
          subject: wellFormed(plan.subject.slice(0, 200)) || "Materia",
          domain: plan.domain,
          level: wellFormed(plan.level.slice(0, 60)),
          methodology_id: plan.methodology.id,
          methods: {
            name: plan.methodology.name,
            techniques: plan.methodology.techniques,
            why: plan.methodology.why,
            flashcard_share: plan.methodology.flashcardShare,
            exercise_formats: plan.methodology.exerciseFormats,
            topics: plan.topics ?? [],
            focus: plan.focus ?? [],
          },
          rationale: wellFormed(plan.rationale.slice(0, 2000)),
          confidence: Math.round(Math.min(1, Math.max(0, plan.confidence)) * 100) / 100,
          fallback_used: plan.fallback_used,
          model: model.slice(0, 100),
        })
        .select("id")
        .single();
      if (error || !data) throw new DbError("db");
      // La materia toma el dominio detectado si el estudiante aún no eligió uno.
      await db
        .from("courses")
        .update({ subject_area: plan.domain })
        .eq("id", job.course_id)
        .eq("owner_id", job.owner_id)
        .is("subject_area", null);
      return data.id as string;
    },

    async saveItems(job: GenerationJob, items: ItemRow[], model: string) {
      // Un reintento del mismo trabajo reemplaza lo que haya guardado antes (sin duplicados).
      const { error: delErr } = await db.from("study_items").delete().eq("job_id", job.id).eq("owner_id", job.owner_id);
      if (delErr) throw new DbError("db");
      const topics = await resolveTopics(db, job, items.map((it) => it.topic_name));
      const { data, error } = await db
        .from("study_items")
        .insert(itemRecords(job, items, topics, model))
        .select("id");
      if (error || !data) throw new DbError("db");
      return data.map((r) => r.id as string);
    },

    async saveMock(job, mock, itemIds) {
      const dropItems = () => db.from("study_items").delete().eq("job_id", job.id).eq("owner_id", job.owner_id);
      await db.from("mock_exams").delete().eq("job_id", job.id).eq("owner_id", job.owner_id);
      const { data, error } = await db
        .from("mock_exams")
        .insert({ owner_id: job.owner_id, course_id: job.course_id, job_id: job.id, ...mock })
        .select("id")
        .single();
      if (error || !data) {
        await dropItems();
        throw new DbError("db");
      }
      const { error: qErr } = await db.from("mock_questions").insert(
        itemIds.map((id, i) => ({ mock_exam_id: data.id, position: i + 1, owner_id: job.owner_id, study_item_id: id })),
      );
      if (qErr) {
        await db.from("mock_exams").delete().eq("id", data.id);
        await dropItems();
        throw new DbError("db");
      }
      return data.id as string;
    },

    async sheetTopic(job) {
      const topicId = job.params.focus_topic_id;
      if (!topicId) return null;
      const [topic, items] = await Promise.all([
        db.from("topics").select("name").eq("owner_id", job.owner_id).eq("course_id", job.course_id).eq("id", topicId).maybeSingle(),
        db.from("study_items").select("source_upload_id, source_page").eq("owner_id", job.owner_id).eq("course_id", job.course_id).eq("topic_id", topicId).not("source_upload_id", "is", null).limit(PAGE_SIZE),
      ]);
      if (topic.error || items.error) throw new DbError("db");
      if (!topic.data) return null;
      return {
        topic: topic.data.name as string,
        cited: (items.data ?? []).map((i) => ({ sourceId: i.source_upload_id as string, page: i.source_page as number })),
      };
    },

    async saveSheet(job, sheet, model) {
      // Un archivo borrado mientras la IA escribía ya no pasa por el trigger: su cita se quita aquí.
      const { data: uploads, error: upErr } = await db.from("uploads").select("id").eq("owner_id", job.owner_id).in("id", [...new Set(sheet.sources.map((s) => s.upload_id))]);
      if (upErr) throw new DbError("db");
      const alive = new Set((uploads ?? []).map((u) => u.id as string));
      const { error: delErr } = await db.from("topic_sheets").delete().eq("job_id", job.id).eq("owner_id", job.owner_id);
      if (delErr) throw new DbError("db");
      const { data, error } = await db
        .from("topic_sheets")
        .insert({
          owner_id: job.owner_id,
          course_id: job.course_id,
          topic_id: job.params.focus_topic_id,
          job_id: job.id,
          body: sheet.body,
          sources: sheet.sources.map((s) => (alive.has(s.upload_id) ? s : { deleted: true })),
          model: model.slice(0, 100),
        })
        .select("id")
        .single();
      if (error || !data) throw new DbError("db");
      return data.id as string;
    },

    async countMocks(ownerId, courseId) {
      const { count } = await db
        .from("mock_exams")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", ownerId)
        .eq("course_id", courseId);
      return count ?? 0;
    },

    async existingItems(ownerId, courseId, kind) {
      const rows = await all<{ body: { front?: string; back?: string } }>((from, to) => {
        const q = db.from("study_items").select("body").eq("owner_id", ownerId).eq("course_id", courseId);
        return (kind === "flashcards" ? q.eq("type", "flashcard") : q.neq("type", "flashcard")).eq("in_mock", kind === "mock").order("created_at").range(from, to);
      });
      return rows.map((r) => ({ front: r.body.front ?? "", back: r.body.back ?? "" })).filter((r) => r.front);
    },

    async practiceContext(job) {
      const topicId = job.params.focus_topic_id;
      const [weak, topic, last, done] = await Promise.all([
        db.from("topic_strength").select("name, strength").eq("owner_id", job.owner_id).eq("course_id", job.course_id).lt("strength", WEAK_STRENGTH).order("strength").limit(MAX_WEAK_TOPICS),
        topicId ? db.from("topics").select("name").eq("owner_id", job.owner_id).eq("course_id", job.course_id).eq("id", topicId).maybeSingle() : null,
        db.from("mock_exams").select("blueprint").eq("owner_id", job.owner_id).eq("course_id", job.course_id).eq("blueprint->>based_on", "past_exam").order("created_at", { ascending: false }).limit(1).maybeSingle(),
        db.from("jobs").select("id", { count: "exact", head: true }).eq("owner_id", job.owner_id).eq("course_id", job.course_id).in("kind", ["exercises", "mock"]).eq("status", "hecho"),
      ]);
      if (weak.error || topic?.error || last.error || done.error) throw new DbError("db");
      return {
        weak: (weak.data ?? []).map((t) => ({ name: t.name as string, weight: 1 - Number(t.strength) })),
        focusTopic: (topic?.data?.name as string | undefined) ?? null,
        previousBlueprint: last.data?.blueprint ?? null,
        generations: done.count ?? 0,
      };
    },

    async savedCards(ownerId, courseId) {
      const rows = await all<{ body: { front?: string; back?: string }; source_upload_id: string | null; source_page: number | null; job_id: string | null }>((from, to) =>
        db
          .from("study_items")
          .select("body, source_upload_id, source_page, job_id")
          .eq("owner_id", ownerId)
          .eq("course_id", courseId)
          .eq("type", "flashcard")
          .eq("in_mock", false)
          .order("created_at")
          .order("id")
          .range(from, to),
      );
      return rows.map((r) => ({ front: r.body.front ?? "", back: r.body.back ?? "", sourceId: r.source_upload_id, page: r.source_page, jobId: r.job_id }));
    },

    async appendCards(job, items, model) {
      const topics = await resolveTopics(db, job, items.map((it) => it.topic_name));
      const { data, error } = await db.from("study_items").insert(itemRecords(job, items, topics, model)).select("id");
      if (error || !data) throw new DbError("db");
      return data.length;
    },

    async isActive(jobId) {
      const { data, error } = await db.from("jobs").select("status").eq("id", jobId).maybeSingle();
      if (error) throw new DbError("db");
      return data?.status === "en_curso";
    },

    async pause(job, errorCode, until) {
      const { error } = await db
        .from("jobs")
        .update({
          status: "pendiente",
          last_error_code: errorCode,
          locked_at: null,
          run_after: until.toISOString(),
          // Quedarse sin cuota no es un fallo: no gasta uno de los intentos.
          attempts: Math.max(0, job.attempts - 1),
          updated_at: new Date().toISOString(),
        })
        .eq("id", job.id)
        .eq("status", "en_curso");
      if (error) throw new DbError("db");
    },

    async setProgress(jobId, progress, result) {
      const { error } = await db.from("jobs").update({ progress, ...(result ? { result } : {}), updated_at: new Date().toISOString() }).eq("id", jobId).eq("status", "en_curso");
      if (error) throw new DbError("db");
    },

    async finish(jobId: string, resultRef: string | null, result: JobResult) {
      const { error } = await db
        .from("jobs")
        .update({ status: "hecho", progress: 100, result_ref: resultRef, result, last_error_code: null, locked_at: null, updated_at: new Date().toISOString() })
        .eq("id", jobId)
        .eq("status", "en_curso"); // si la persona lo canceló, queda cancelado
      if (error) throw new DbError("db");
    },

    async fail(jobId: string, errorCode: string, retryInSeconds: number | null) {
      const code = /^[a-z_]{1,40}$/.test(errorCode) ? errorCode : "generation_failed";
      const { error } = await db
        .from("jobs")
        .update(
          retryInSeconds === null
            ? { status: "error", last_error_code: code, locked_at: null, updated_at: new Date().toISOString() }
            : {
                status: "pendiente",
                last_error_code: code,
                locked_at: null,
                run_after: new Date(Date.now() + retryInSeconds * 1000).toISOString(),
                updated_at: new Date().toISOString(),
              },
        )
        .eq("id", jobId)
        .eq("status", "en_curso");
      if (error) throw new DbError("db");
    },
  };
}

/**
 * Consumo de tokens de una cuenta, escrito por el worker (la clave de servicio no tiene auth.uid(),
 * así que owner_id va explícito). Mismo tope mensual que SupabaseUsageSink.
 */
export class OwnerUsageSink implements UsageSink {
  constructor(
    private readonly db: SupabaseClient,
    private readonly ownerId: string,
  ) {}

  async record(u: LlmUsage): Promise<void> {
    const { error } = await this.db.from("llm_usage").insert({
      owner_id: this.ownerId,
      purpose: u.purpose,
      model: u.model,
      input_tokens: u.input_tokens,
      output_tokens: u.output_tokens,
    });
    if (error) throw new LlmError("llm_unavailable", "No se pudo registrar el consumo de tokens.");
  }

  async tokensThisMonth(): Promise<number> {
    const start = new Date();
    const monthStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)).toISOString();
    const rows = await all<{ input_tokens: number; output_tokens: number }>((from, to) =>
      this.db
        .from("llm_usage")
        .select("input_tokens, output_tokens")
        .eq("owner_id", this.ownerId)
        .gte("at", monthStart)
        .range(from, to),
    ).catch(() => {
      throw new LlmError("llm_unavailable", "No se pudo leer el consumo de tokens.");
    });
    return rows.reduce((s, r) => s + r.input_tokens + r.output_tokens, 0);
  }
}
