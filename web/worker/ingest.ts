/**
 * Worker de ingesta (FU-03). Proceso Node aparte de Next: `npm run worker`.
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
  const scan = scanConfigFromEnv();
  let stopping = false;
  let lastCleanup = 0;
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => (stopping = true));
  log("info", { event: "worker_started" });

  while (!stopping) {
    if (Date.now() - lastCleanup > CLEANUP_EVERY_MS) {
      lastCleanup = Date.now();
      const removed = await cleanupStaging(db).catch(() => 0);
      if (removed) log("info", { event: "staging_cleanup", status: removed });
    }
    const { data, error } = await db.rpc("claim_job");
    const job = (Array.isArray(data) ? data[0] : null) as (JobRow & { kind: string; owner_id: string }) | null;
    if (error || !job) {
      await new Promise((r) => setTimeout(r, IDLE_MS));
      continue;
    }
    const started = Date.now();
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
  log("info", { event: "worker_stopped" });
}

void main();
