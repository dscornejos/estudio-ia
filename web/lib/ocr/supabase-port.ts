import type { SupabaseClient } from "@supabase/supabase-js";
import { MATERIAL_BUCKET } from "../ingest/supabase-port";
import type { OcrPort, OcrUpload } from "./run";

/** Adaptador sobre Supabase con la clave secreta (solo el worker). */
export function ocrPort(db: SupabaseClient): OcrPort {
  const check = (error: unknown) => {
    if (error) throw new Error("db"); // sin detalles: pueden traer datos
  };
  const patch = async (id: string, fields: Record<string, unknown>) =>
    check((await db.from("jobs").update({ locked_at: null, updated_at: new Date().toISOString(), ...fields }).eq("id", id).eq("status", "en_curso")).error);
  return {
    async getUpload(id) {
      const { data, error } = await db.from("uploads").select("id, owner_id, object_key, status, ocr_todo, text_chars").eq("id", id).maybeSingle();
      check(error);
      return (data as OcrUpload | null) ?? null;
    },
    async download(key) {
      const { data, error } = await db.storage.from(MATERIAL_BUCKET).download(key);
      if (error) {
        const { status, statusCode } = error as { status?: number; statusCode?: string };
        if ([400, 404].includes(status ?? Number(statusCode))) return null;
        throw new Error("storage");
      }
      return new Uint8Array(await data.arrayBuffer());
    },
    async textUsed(ownerId) {
      const { data, error } = await db.rpc("text_used", { p_owner: ownerId, p_except: null });
      check(error);
      return Number(data ?? 0);
    },
    async save(jobId, g) {
      const { data, error } = await db.rpc("save_ocr", { p_job_id: jobId, p_from: g.from, p_next: g.next, p_pages: g.pages, p_chunks: g.chunks, p_done: g.done, p_progress: g.progress });
      check(error);
      return data === true;
    },
    start: async (id, total) => check((await db.from("jobs").update({ result: { total } }).eq("id", id).eq("status", "en_curso")).error),
    finish: (id) => patch(id, { status: "hecho", progress: 100, last_error_code: null }),
    requeue: (id, attempts, at, errorCode) => patch(id, { status: "pendiente", attempts, run_after: at.toISOString(), last_error_code: errorCode }),
    fail: (id, errorCode) => patch(id, { status: "error", last_error_code: errorCode }),
  };
}
