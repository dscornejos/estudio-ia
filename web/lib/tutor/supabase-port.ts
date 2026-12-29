/** Puerto del tutor con la clave de servicio (solo el worker): cada consulta filtra por owner_id. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { toCoreKind, type UploadKind } from "../material/kinds";
import { learnerHint } from "../study/learner/hint";
import { DEFAULT_PREFERENCES, PREFERENCE_COLUMNS, preferencesSchema } from "../study/preferences";
import type { PageRef, TutorChunk } from "./passages";
import { TutorDbError, type TutorContext, type TutorPort } from "./run";
import type { TutorReply } from "./types";

const HISTORY = 6;

type ChunkDb = { id: string; upload_id: string; page_start: number; page_end: number; content: string; uploads: { kind: string; status: string } };
type ItemDb = {
  type: string;
  body: { front?: string; back?: string; options?: string[]; solution_steps?: string[] };
  source_upload_id: string | null;
  source_page: number | null;
};

/** Devuelve los datos o lanza TutorDbError. */
function must<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw new TutorDbError("db");
  return r.data;
}

export function tutorPort(db: SupabaseClient): TutorPort {
  return {
    async loadContext(job): Promise<TutorContext> {
      const thread = must(await db.from("tutor_threads").select("course_id, study_item_id").eq("id", job.thread_id).eq("owner_id", job.owner_id).maybeSingle());
      if (!thread) throw new TutorDbError("thread");
      const rows = must(
        await db
          .from("tutor_messages")
          .select("role, content, reply")
          .eq("thread_id", job.thread_id)
          .eq("owner_id", job.owner_id)
          .eq("status", "hecho")
          .lt("seq", job.seq)
          .order("seq", { ascending: false })
          .limit(HISTORY + 1),
      ) as { role: "estudiante" | "tutor"; content: string | null; reply: TutorReply | null }[] | null;
      const [question, ...older] = rows ?? [];
      if (!question?.content || question.role !== "estudiante") throw new TutorDbError("question");

      const [course, plan, prefs, item, hint] = await Promise.all([
        db.from("courses").select("name").eq("id", thread.course_id).eq("owner_id", job.owner_id).maybeSingle(),
        db.from("study_plans").select("subject, level").eq("course_id", thread.course_id).eq("owner_id", job.owner_id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        db.from("study_preferences").select(PREFERENCE_COLUMNS).eq("owner_id", job.owner_id).maybeSingle(),
        thread.study_item_id
          ? db.from("study_items").select("type, body, source_upload_id, source_page").eq("id", thread.study_item_id).eq("owner_id", job.owner_id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        learnerHint(db, job.owner_id, thread.course_id),
      ]);
      const it = must(item) as ItemDb | null;
      // Plan, nombre y preferencias mejoran la respuesta pero no son imprescindibles.
      const parsed = preferencesSchema.safeParse(prefs.data);
      return {
        courseId: thread.course_id,
        message: question.content,
        history: older.reverse(),
        item: it && {
          type: it.type,
          front: it.body.front ?? "",
          back: it.body.back ?? "",
          options: it.body.options ?? [],
          solution_steps: it.body.solution_steps ?? [],
          source: it.source_upload_id && it.source_page ? { upload_id: it.source_upload_id, page: it.source_page } : null,
        },
        subject: plan.data?.subject ?? course.data?.name ?? "",
        level: plan.data?.level ?? "",
        preferences: parsed.success || hint ? { ...(parsed.success ? parsed.data : DEFAULT_PREFERENCES), hint } : null,
      };
    },

    async search(ownerId, courseId, query, context, limit) {
      const rows = must(await db.rpc("tutor_search", { p_owner: ownerId, p_course_id: courseId, p_query: query, p_context: context, p_limit: limit }));
      return ((rows ?? []) as (Omit<TutorChunk, "id" | "kind"> & { chunk_id: string; kind: UploadKind })[]).map(({ chunk_id, kind, ...c }) => ({
        ...c,
        id: chunk_id,
        kind: toCoreKind(kind),
      }));
    },

    async chunksForPages(ownerId, courseId, refs) {
      const lists = await Promise.all(
        refs.map(async (r) => {
          const rows = must(
            await db
              .from("chunks")
              .select("id, upload_id, page_start, page_end, content, uploads!inner(kind, status)")
              .eq("owner_id", ownerId)
              .eq("course_id", courseId)
              .eq("upload_id", r.upload_id)
              .eq("uploads.status", "listo")
              .lte("page_start", r.page)
              .gte("page_end", r.page)
              .order("chunk_index")
              .limit(2),
          ) as unknown as ChunkDb[];
          return rows.map(({ uploads, ...c }) => ({ ...c, kind: toCoreKind(uploads.kind as UploadKind), score: 0, only_page: r.page }));
        }),
      );
      return lists.flat();
    },

    async pageTexts(ownerId, refs) {
      const byUpload = new Map<string, number[]>();
      for (const r of refs) byUpload.set(r.upload_id, [...(byUpload.get(r.upload_id) ?? []), r.page]);
      const lists = await Promise.all(
        [...byUpload].map(async ([id, pages]) =>
          must(await db.from("upload_texts").select("upload_id, page, content").eq("owner_id", ownerId).eq("upload_id", id).in("page", pages)),
        ),
      );
      return lists.flat() as (PageRef & { content: string })[];
    },

    async finish(job, reply, model) {
      must(await db.rpc("finish_tutor_message", { p_message_id: job.id, p_attempt: job.attempts, p_reply: reply, p_model: model }));
    },

    async fail(job, errorCode) {
      must(
        await db
          .from("tutor_messages")
          .update({ status: "error", error_code: /^[a-z_]{1,40}$/.test(errorCode) ? errorCode : "tutor_failed", locked_at: null })
          .eq("id", job.id)
          .eq("status", "en_curso")
          .eq("attempts", job.attempts),
      );
    },
  };
}
