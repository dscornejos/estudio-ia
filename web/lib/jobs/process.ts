import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_GENERATION_ATTEMPTS, runGenerationJob, type GenerationJob } from "../generation/run";
import { generationPort, OwnerUsageSink } from "../generation/supabase-port";
import { runIngestJob, type IngestOptions, type JobRow } from "../ingest/pipeline";
import { supabasePort } from "../ingest/supabase-port";
import { metered } from "../llm/metered";
import { modelRoles } from "../llm/models";
import { resumable, type SliceLimits } from "../llm/resumable";
import type { LlmClient } from "../llm/types";
import { runOcrJob, type OcrJob } from "../ocr/run";
import { ocrPort } from "../ocr/supabase-port";
import { log } from "../log";
import { pauseJob, responseStore, forgetResponses } from "./slices";

/** Fila que devuelve claim_job(). */
export type ClaimedJob = JobRow & { kind: string; owner_id: string; progress?: number };

export type ProcessOptions = {
  llm: LlmClient | null;
  ingest: IngestOptions;
  /** Con límites de tiempo, la generación se hace por tramos (ver lib/llm/resumable.ts). */
  slice?: SliceLimits;
  /** Proceso compilado que lee imágenes, donde no hay tsx. */
  ocrChild?: string;
};

/** Cuánto lee de un tirón antes de ceder el turno: un libro escaneado puede tardar media hora. */
const OCR_SLICE_MS = 45_000;

/** Ejecuta un trabajo ya reclamado. "tramo": queda pendiente y hay que seguirlo ya mismo en otro tramo. */
export async function processJob(db: SupabaseClient, job: ClaimedJob, opts: ProcessOptions): Promise<"terminado" | "tramo"> {
  const started = Date.now();
  if (job.kind === "ingest") {
    const outcome = await runIngestJob(supabasePort(db), job, opts.ingest);
    log(outcome.status === "listo" || outcome.status === "omitido" ? "info" : "warn", {
      event: "ingest_job",
      job_id: job.id,
      user_id: job.owner_id,
      status: outcome.status,
      error_code: "errorCode" in outcome ? outcome.errorCode : undefined,
      duration_ms: Date.now() - started,
    });
    return "terminado";
  }

  if (job.kind === "ocr") {
    const outcome = await runOcrJob(ocrPort(db), job as unknown as OcrJob, {
      llm: opts.llm && metered(opts.llm, new OwnerUsageSink(db, job.owner_id)),
      // En la nube el tramo termina antes del límite de la función: leer una página puede tardar un minuto.
      until: opts.slice ? Math.min(started + 120_000, opts.slice.stopAt - 90_000) : started + OCR_SLICE_MS,
      childPath: opts.ocrChild,
    });
    log(outcome.status === "error" || outcome.status === "reintento" ? "warn" : "info", {
      event: "ocr_job",
      job_id: job.id,
      user_id: job.owner_id,
      status: outcome.status,
      error_code: "errorCode" in outcome ? outcome.errorCode : undefined,
      duration_ms: Date.now() - started,
    });
    return outcome.status === "tramo" ? "tramo" : "terminado";
  }

  const gen = job as unknown as GenerationJob;
  const port = generationPort(db);
  if (!opts.llm) {
    await port.fail(gen.id, "llm_not_configured", null);
    log("warn", { event: "generation_job", job_id: gen.id, user_id: gen.owner_id, status: "error", error_code: "llm_not_configured" });
    return "terminado";
  }
  const base = metered(opts.llm, new OwnerUsageSink(db, gen.owner_id));
  const sliced = opts.slice ? resumable(base, responseStore(db, gen.id), opts.slice) : null;
  if (sliced) {
    // Al retomar, la barra no retrocede: solo se informa un avance mayor que el ya guardado.
    const report = port.setProgress;
    port.setProgress = (id, n, result) => (result || n > (job.progress ?? 0) ? report(id, n, result) : Promise.resolve());
  }
  const res = await runGenerationJob(port, sliced ?? base, gen, modelRoles().generation);
  if (sliced) await sliced.settle();

  let sliceEnded = res.status === "tramo";
  if (res.status === "tramo" && sliced) {
    const moved = sliced.saved > 0 || res.advanced;
    // Un tramo sin ninguna respuesta nueva cuenta como intento: así no se repite para siempre.
    if (!moved && gen.attempts >= MAX_GENERATION_ATTEMPTS) {
      await port.fail(gen.id, "llm_unavailable", null);
      sliceEnded = false;
    } else {
      await pauseJob(db, gen.id, moved ? 0 : gen.attempts);
    }
  }
  // Con la cuota agotada ("pausado") también se conserva lo ya respondido, para seguir cuando se renueve.
  const willRetry = sliceEnded || res.status === "pausado" || (res.status === "error" && res.retry);
  if (sliced && !willRetry) await forgetResponses(db, gen.id);
  log(res.status === "hecho" || sliceEnded ? "info" : "warn", {
    event: "generation_job",
    job_id: gen.id,
    user_id: gen.owner_id,
    status: sliceEnded ? "tramo" : res.status === "tramo" ? "error" : res.status,
    error_code: "errorCode" in res ? res.errorCode : undefined,
    duration_ms: Date.now() - started,
  });
  return sliceEnded ? "tramo" : "terminado";
}
