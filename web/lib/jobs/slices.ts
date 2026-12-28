import type { SupabaseClient } from "@supabase/supabase-js";
import { DbError } from "../generation/run";
import type { ResponseStore } from "../llm/resumable";

/** Respuestas del modelo de un trabajo a medias (tabla job_llm_responses, solo clave de servicio). */
export function responseStore(db: SupabaseClient, jobId: string): ResponseStore {
  return {
    async get(key) {
      const { data, error } = await db.from("job_llm_responses").select("data").eq("job_id", jobId).eq("request_hash", key).maybeSingle();
      if (error) throw new DbError("db");
      return data ? (data as { data: unknown }).data : undefined;
    },
    async put(key, value) {
      const { error } = await db.from("job_llm_responses").upsert({ job_id: jobId, request_hash: key, data: value });
      if (error) throw new DbError("db");
    },
  };
}

/** Devuelve el trabajo a la cola para seguirlo ya mismo en otro tramo. */
export async function pauseJob(db: SupabaseClient, jobId: string, attempts: number): Promise<void> {
  const at = new Date().toISOString();
  const { error } = await db
    .from("jobs")
    .update({ status: "pendiente", attempts, locked_at: null, run_after: at, updated_at: at })
    .eq("id", jobId)
    .eq("status", "en_curso");
  if (error) throw new DbError("db");
}

export async function forgetResponses(db: SupabaseClient, jobId: string): Promise<void> {
  // Si falla no importa: se borran con el trabajo y no son visibles para nadie.
  await db.from("job_llm_responses").delete().eq("job_id", jobId);
}

/** Señal de vida del trabajo: sin ella en 5 min, claim_job lo da por caído y lo retoma. */
export async function heartbeat(db: SupabaseClient, jobId: string): Promise<void> {
  await db.from("jobs").update({ locked_at: new Date().toISOString() }).eq("id", jobId).eq("status", "en_curso");
}
