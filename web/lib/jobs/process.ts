import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_GENERATION_ATTEMPTS, runGenerationJob, type GenerationJob } from "../generation/run";
import { generationPort, OwnerUsageSink } from "../generation/supabase-port";
import { runIngestJob, type IngestOptions, type JobRow } from "../ingest/pipeline";
import { supabasePort } from "../ingest/supabase-port";
import { metered } from "../llm/metered";
import { modelRoles } from "../llm/models";
import { resumable, type SliceLimits } from "../llm/resumable";
import type { LlmClient } from "../llm/types";
import { log } from "../log";
import { pauseJob, responseStore, forgetResponses } from "./slices";

/** Fila que devuelve claim_job(). */
export type ClaimedJob = JobRow & { kind: string; owner_id: string; progress?: number };

export type ProcessOptions = {
  llm: LlmClient | null;
  ingest: IngestOptions;
  /** Con límites de tiempo, la generación se hace por tramos (ver lib/llm/resumable.ts). */
  slice?: SliceLimits;
};

/** Ejecuta un trabajo ya reclamado. "pausado": queda pendiente y hay que seguirlo en otro tramo. */
export async function processJob(db: SupabaseClient, job: ClaimedJob, opts: ProcessOptions): Promise<"terminado" | "pausado"> {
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
    port.setProgress = (id, n) => (n > (job.progress ?? 0) ? report(id, n) : Promise.resolve());
  }
  const res = await runGenerationJob(port, sliced ?? base, gen, modelRoles().generation);
  if (sliced) await sliced.settle();

  let paused = res.status === "pausado";
  if (paused && sliced) {
    // Un tramo sin ninguna respuesta nueva cuenta como intento: así no se repite para siempre.
    if (sliced.saved === 0 && gen.attempts >= MAX_GENERATION_ATTEMPTS) {
      await port.fail(gen.id, "llm_unavailable", null);
      paused = false;
    } else {
      await pauseJob(db, gen.id, sliced.saved > 0 ? 0 : gen.attempts);
    }
  }
  const willRetry = paused || (res.status === "error" && res.retry);
  if (sliced && !willRetry) await forgetResponses(db, gen.id);
  log(res.status === "hecho" || paused ? "info" : "warn", {
    event: "generation_job",
    job_id: gen.id,
    user_id: gen.owner_id,
    status: paused ? "pausado" : res.status === "hecho" ? "hecho" : "error",
    error_code: res.status === "error" ? res.errorCode : undefined,
    duration_ms: Date.now() - started,
  });
  return paused ? "pausado" : "terminado";
}
