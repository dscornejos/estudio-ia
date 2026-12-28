/**
 * Worker de ingesta (FU-03), de generación con IA (FU-06) y del tutor (DU-07). Proceso Node aparte de Next: `npm run worker`.
 * La generación necesita además la clave del proveedor LLM (LLM_PROVIDER: anthropic → ANTHROPIC_API_KEY,
 * gemini → GEMINI_API_KEY); sin ella los trabajos de generación terminan con error llm_not_configured
 * y la ingesta sigue funcionando.
 * Toma trabajos de public.jobs con claim_job() (FOR UPDATE SKIP LOCKED), así que se pueden
 * correr varias réplicas. Necesita NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY; en producción
 * también CLAMAV_HOST y CLAMAV_REQUIRED=true, y debe correr en un contenedor sin red de salida salvo
 * hacia Supabase y clamd (el extractor no necesita red).
 */
import { createClient } from "@supabase/supabase-js";
import { cleanupStaging } from "../lib/ingest/cleanup";
import { runIngestJob, type JobRow } from "../lib/ingest/pipeline";
import { scanConfigFromEnv } from "../lib/ingest/scan";
import { supabasePort } from "../lib/ingest/supabase-port";
import { log } from "../lib/log";
import { runGenerationJob, type GenerationJob } from "../lib/generation/run";
import { generationPort, OwnerUsageSink } from "../lib/generation/supabase-port";
import { metered } from "../lib/llm/metered";
import { modelRoles } from "../lib/llm/models";
import { createLlm } from "../lib/llm/provider";
import { runTutorLoop } from "../lib/tutor/loop";
import { workLoop } from "../lib/worker/loop";

const IDLE_MS = 2000;
const CLEANUP_EVERY_MS = 60 * 60 * 1000;

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    log("error", { event: "worker_config_missing" });
    process.exit(1);
  }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const port = supabasePort(db);
  const genPort = generationPort(db);
  const llmBase = createLlm();
  const model = modelRoles().generation;
  const scan = scanConfigFromEnv();
  let stopping = false;
  let lastCleanup = 0;
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => (stopping = true));
  log("info", { event: "worker_started" });
  // El tutor responde en paralelo: no espera a que termine una generación.
  const tutor = runTutorLoop(db, llmBase, model, () => stopping);

  type Claimed = JobRow & { kind: string; owner_id: string };
  const claim = (fn: "claim_job" | "claim_ingest_job") => async (): Promise<Claimed | null> => {
    if (Date.now() - lastCleanup > CLEANUP_EVERY_MS) {
      lastCleanup = Date.now();
      const removed = await cleanupStaging(db).catch(() => 0);
      if (removed) log("info", { event: "staging_cleanup", status: removed });
    }
    const { data, error } = await db.rpc(fn);
    if (error) throw new Error("db");
    return (Array.isArray(data) ? data[0] : null) as Claimed | null;
  };

  async function run(job: Claimed) {
    const started = Date.now();
    if (job.kind !== "ingest") {
      const gen = job as unknown as GenerationJob;
      if (!llmBase) {
        await genPort.fail(gen.id, "llm_not_configured", null);
        log("warn", { event: "generation_job", job_id: gen.id, user_id: gen.owner_id, status: "error", error_code: "llm_not_configured" });
        return;
      }
      const llm = metered(llmBase, new OwnerUsageSink(db, gen.owner_id));
      const res = await runGenerationJob(genPort, llm, gen, model);
      log(res.status === "hecho" ? "info" : "warn", {
        event: "generation_job",
        job_id: gen.id,
        user_id: gen.owner_id,
        status: res.status,
        error_code: res.status === "hecho" ? undefined : res.errorCode,
        duration_ms: Date.now() - started,
      });
      return;
    }
    const outcome = await runIngestJob(port, job, { scan });
    log(outcome.status === "listo" || outcome.status === "omitido" ? "info" : "warn", {
      event: "ingest_job",
      job_id: job.id,
      user_id: job.owner_id,
      status: outcome.status,
      error_code: "errorCode" in outcome ? outcome.errorCode : undefined,
      duration_ms: Date.now() - started,
    });
  }

  const shared = {
    run,
    async heartbeat(id: string) {
      await db.from("jobs").update({ locked_at: new Date().toISOString() }).eq("id", id).eq("status", "en_curso");
    },
    stopping: () => stopping,
    onError: (event: string, job_id?: string) => log("error", { event, job_id }),
    running: new Set<string>(),
    idleMs: IDLE_MS,
  };
  // El segundo ciclo solo procesa archivos: una generación larga no deja esperando a una subida.
  await Promise.all([workLoop({ ...shared, claim: claim("claim_job") }), workLoop({ ...shared, claim: claim("claim_ingest_job") }), tutor]);
  log("info", { event: "worker_stopped" });
  // Puede quedar abierta la llamada al modelo de una respuesta del tutor ya devuelta a la cola.
  process.exit(0);
}

void main();
