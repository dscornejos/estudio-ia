import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chunkPages } from "./chunk";
import { extractInSandbox } from "./sandbox";
import { scanBytes, ScannerUnavailable, type ScanConfig } from "./scan";
import { stripInvisible, wellFormed } from "../text/invisible";
import { DEFAULT_EXTRACT_LIMITS, MAX_ACCOUNT_TEXT, MAX_FILE_TEXT, type Chunk, type ExtractLimits, type PageText } from "./types";

/**
 * Ingesta de un archivo (FU-03, REQ-011, 014, 015, 018):
 * staging → tamaño real y cuota → hash y duplicados en la misma cuenta → antimalware →
 * extracción aislada por página → troceo → guardar texto y trozos → promoción al almacenamiento
 * definitivo. Ningún paso escribe contenido en logs ni en códigos de error.
 */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024 // 50 MB en plan gratuito de Supabase; 100 MB (REQ-011) al pasar a Pro;
export const MAX_ATTEMPTS = 5;

export type UploadRow = {
  id: string;
  owner_id: string;
  course_id: string;
  object_key: string;
  file_name: string;
  bytes: number;
  status: string;
};

export type JobRow = { id: string; upload_id: string | null; attempts: number };

/** Puerto hacia base y almacenamiento; el adaptador real está en supabase-port.ts. */
export interface IngestPort {
  getUpload(id: string): Promise<UploadRow | null>;
  updateUpload(id: string, patch: Record<string, unknown>): Promise<void>;
  /** null si el objeto no existe en staging. */
  downloadStaging(key: string): Promise<Uint8Array | null>;
  removeStaging(key: string): Promise<void>;
  /** Copia al bucket definitivo y borra de staging. */
  promote(key: string): Promise<void>;
  removeMaterial(key: string): Promise<void>;
  hasDuplicate(ownerId: string, sha256: string, exceptUploadId: string): Promise<boolean>;
  /** Caracteres de texto que ya guarda la cuenta, sin contar este archivo. */
  textUsed(ownerId: string, exceptUploadId: string): Promise<number>;
  /** Reemplaza (idempotente) el texto por página y los trozos del archivo. */
  replaceText(upload: UploadRow, pages: PageText[], chunks: Chunk[]): Promise<void>;
  updateJob(id: string, patch: Record<string, unknown>): Promise<void>;
}

export type IngestOptions = {
  limits?: ExtractLimits;
  scan?: ScanConfig;
  now?: () => Date;
  /** Para tests: sustituye la extracción aislada. */
  extract?: typeof extractInSandbox;
};

export type IngestOutcome =
  | { status: "listo"; pages: number; ocrPages: number; chunks: number }
  | { status: "error" | "cuarentena"; errorCode: string }
  | { status: "reintento"; errorCode: string }
  | { status: "omitido" };

class Transient extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export async function runIngestJob(port: IngestPort, job: JobRow, opts: IngestOptions = {}): Promise<IngestOutcome> {
  const now = opts.now ?? (() => new Date());
  const upload = job.upload_id ? await port.getUpload(job.upload_id) : null;
  // El archivo se borró, o ya se procesó: no hay nada que hacer.
  if (!upload || !["recibido", "procesando"].includes(upload.status)) {
    await port.updateJob(job.id, { status: "hecho", progress: 100, updated_at: now().toISOString() });
    return { status: "omitido" };
  }

  try {
    const outcome = await ingest(port, upload, job, opts);
    if (outcome.status === "listo") {
      await port.updateJob(job.id, { status: "hecho", progress: 100, last_error_code: null, updated_at: now().toISOString() });
    } else if (outcome.status === "error" || outcome.status === "cuarentena") {
      await port.updateJob(job.id, { status: "error", last_error_code: outcome.errorCode, updated_at: now().toISOString() });
    }
    return outcome;
  } catch (err) {
    const code = err instanceof Transient ? err.code : err instanceof ScannerUnavailable ? err.code : "internal";
    if (job.attempts >= MAX_ATTEMPTS) {
      await port.removeStaging(upload.object_key).catch(() => undefined);
      await port.updateUpload(upload.id, { status: "error", error_code: "retry_exhausted" });
      await port.updateJob(job.id, { status: "error", last_error_code: code, updated_at: now().toISOString() });
      return { status: "error", errorCode: "retry_exhausted" };
    }
    // Reintento con espera exponencial: 1, 2, 4, 8 min. El archivo sigue "procesando".
    const delayMs = 60_000 * 2 ** Math.max(0, job.attempts - 1);
    await port.updateJob(job.id, {
      status: "pendiente",
      last_error_code: code,
      locked_at: null,
      run_after: new Date(now().getTime() + delayMs).toISOString(),
      updated_at: now().toISOString(),
    });
    return { status: "reintento", errorCode: code };
  }
}

async function ingest(port: IngestPort, upload: UploadRow, job: JobRow, opts: IngestOptions): Promise<IngestOutcome> {
  const fail = async (status: "error" | "cuarentena", errorCode: string, removeStaging: boolean): Promise<IngestOutcome> => {
    if (removeStaging) await port.removeStaging(upload.object_key);
    await port.updateUpload(upload.id, { status, error_code: errorCode, processed_at: new Date().toISOString() });
    return { status, errorCode };
  };

  await port.updateUpload(upload.id, { status: "procesando", error_code: null });
  await port.updateJob(job.id, { progress: 5 });

  let bytes: Uint8Array | null;
  try {
    bytes = await port.downloadStaging(upload.object_key);
  } catch {
    throw new Transient("storage_unavailable");
  }
  if (!bytes) return fail("error", "missing_file", false);

  // Tamaño real (REQ-011): el declarado sirvió para reservar cuota; el real no puede superarlo.
  if (bytes.byteLength > MAX_UPLOAD_BYTES) return fail("error", "too_large", true);
  if (bytes.byteLength > upload.bytes) return fail("error", "size_mismatch", true);
  if (bytes.byteLength !== upload.bytes) await port.updateUpload(upload.id, { bytes: bytes.byteLength });

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  // Deduplicación solo dentro de la misma cuenta (REQ-015).
  if (await port.hasDuplicate(upload.owner_id, sha256, upload.id)) return fail("error", "duplicate", true);
  await port.updateUpload(upload.id, { sha256 });
  await port.updateJob(job.id, { progress: 15 });

  // Antimalware antes de procesar (REQ-014). Positivo: cuarentena; el objeto queda en staging
  // (sin acceso de nadie) y la limpieza lo borra a los 7 días.
  if ((await scanBytes(bytes, opts.scan)) === "infected") return fail("cuarentena", "malware", false);
  await port.updateJob(job.id, { progress: 30 });

  // Extracción aislada (REQ-018) a partir de un archivo temporal privado.
  const dir = await mkdtemp(join(tmpdir(), "ingesta-"));
  let result;
  try {
    const file = join(dir, "original");
    await writeFile(file, bytes, { mode: 0o600 });
    result = await (opts.extract ?? extractInSandbox)(file, opts.limits ?? DEFAULT_EXTRACT_LIMITS, { fileName: upload.file_name });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  if (!result.ok) return fail("error", result.errorCode, true);
  await port.updateJob(job.id, { progress: 70 });

  // Postgres no admite U+0000 en text: pdf.js y algunos XML lo traen en texto legítimo.
  // Los caracteres invisibles se quitan: la persona no los ve y el modelo sí los leería.
  const pages = result.pages.map((p) => ({ ...p, text: stripInvisible(wellFormed(p.text)) }));
  const textChars = pages.reduce((n, p) => n + p.text.length, 0);
  if (textChars > MAX_FILE_TEXT) return fail("error", "too_much_text", true);
  if ((await port.textUsed(upload.owner_id, upload.id)) + textChars > MAX_ACCOUNT_TEXT) return fail("error", "text_quota", true);
  const chunks = chunkPages(pages);
  const ocrPages = pages.filter((p) => p.needsOcr).length;
  await port.replaceText(upload, pages, chunks);
  await port.updateJob(job.id, { progress: 90 });

  try {
    await port.promote(upload.object_key);
  } catch {
    throw new Transient("storage_unavailable");
  }
  // Si la persona borró el archivo mientras se procesaba, no dejar el objeto huérfano.
  if (!(await port.getUpload(upload.id))) {
    await port.removeMaterial(upload.object_key);
    return { status: "omitido" };
  }
  await port.updateUpload(upload.id, {
    status: "listo",
    mime: result.mime,
    pages: pages.length,
    ocr_pages: ocrPages,
    // Con páginas por leer, la base encola su lectura al pasar a "listo" (lib/ocr/run.ts).
    ocr_todo: pages.filter((p) => p.needsOcr).map((p) => p.page),
    text_chars: textChars,
    error_code: null,
    processed_at: new Date().toISOString(),
  });
  return { status: "listo", pages: pages.length, ocrPages, chunks: chunks.length };
}
