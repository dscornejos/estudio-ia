import type { SupabaseClient } from "@supabase/supabase-js";
import type { IngestPort, UploadRow } from "./pipeline";
import type { Chunk, PageText } from "./types";

export const STAGING_BUCKET = "material-staging";
export const MATERIAL_BUCKET = "material";
export const DIAGRAM_BUCKET = "laminas";

/** Adaptador del puerto de ingesta sobre Supabase con la clave secreta (solo el worker). */
export function supabasePort(db: SupabaseClient): IngestPort {
  const check = (error: { message: string } | null) => {
    if (error) throw new Error("db"); // sin detalles: pueden traer datos
  };
  return {
    async getUpload(id) {
      const { data, error } = await db
        .from("uploads")
        .select("id, owner_id, course_id, object_key, file_name, bytes, status")
        .eq("id", id)
        .maybeSingle();
      check(error);
      return (data as UploadRow | null) ?? null;
    },
    async updateUpload(id, patch) {
      check((await db.from("uploads").update(patch).eq("id", id)).error);
    },
    async downloadStaging(key) {
      let { data, error } = await db.storage.from(STAGING_BUCKET).download(key);
      // Un reintento tras promover (falló el último guardado) ya no lo encuentra en staging: no es un archivo perdido.
      if (error) {
        const promoted = await db.storage.from(MATERIAL_BUCKET).download(key);
        if (!promoted.error) ({ data, error } = promoted);
      }
      if (error) {
        const status = (error as { status?: number; statusCode?: string }).status ?? Number((error as { statusCode?: string }).statusCode);
        if (status === 404 || status === 400) return null;
        throw new Error("storage");
      }
      if (!data) return null;
      return new Uint8Array(await data.arrayBuffer());
    },
    async removeStaging(key) {
      check((await db.storage.from(STAGING_BUCKET).remove([key])).error);
    },
    async promote(key) {
      const { error } = await db.storage.from(STAGING_BUCKET).move(key, key, { destinationBucket: MATERIAL_BUCKET });
      if (error && !(await db.storage.from(MATERIAL_BUCKET).exists(key)).data) check(error);
    },
    async removeMaterial(key) {
      check((await db.storage.from(MATERIAL_BUCKET).remove([key])).error);
    },
    async hasDuplicate(ownerId, sha256, exceptUploadId) {
      const { count, error } = await db
        .from("uploads")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", ownerId)
        .eq("sha256", sha256)
        .neq("id", exceptUploadId)
        // Un intento fallido no bloquea volver a subir el mismo archivo.
        .in("status", ["recibido", "procesando", "listo", "cuarentena", "bloqueado"]);
      check(error);
      return (count ?? 0) > 0;
    },
    async textUsed(ownerId, exceptUploadId) {
      const { data, error } = await db.rpc("text_used", { p_owner: ownerId, p_except: exceptUploadId });
      check(error);
      return Number(data ?? 0);
    },
    async replaceText(upload: UploadRow, pages: PageText[], chunks: Chunk[]) {
      check((await db.from("chunks").delete().eq("upload_id", upload.id)).error);
      check((await db.from("upload_texts").delete().eq("upload_id", upload.id)).error);
      const textRows = pages
        .filter((p) => !p.needsOcr || p.text.trim())
        .map((p) => ({ upload_id: upload.id, page: p.page, owner_id: upload.owner_id, content: p.text, source: "text" }));
      for (let i = 0; i < textRows.length; i += 200) check((await db.from("upload_texts").insert(textRows.slice(i, i + 200))).error);
      const chunkRows = chunks.map((c) => ({
        owner_id: upload.owner_id,
        course_id: upload.course_id,
        upload_id: upload.id,
        chunk_index: c.index,
        page_start: c.pageStart,
        page_end: c.pageEnd,
        content: c.content,
      }));
      for (let i = 0; i < chunkRows.length; i += 200) check((await db.from("chunks").insert(chunkRows.slice(i, i + 200))).error);
    },
    async updateJob(id, patch) {
      check((await db.from("jobs").update({ updated_at: new Date().toISOString(), ...patch }).eq("id", id)).error);
    },
  };
}
