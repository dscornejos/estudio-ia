import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { after } from "next/server";
import { extractInSandbox } from "../ingest/sandbox";
import { scanConfigFromEnv } from "../ingest/scan";
import { createLlm } from "../llm/provider";
import { log } from "../log";
import { createAdminClient } from "../material/admin";
import { HEARTBEAT_MS } from "../worker/loop";
import { processJob, type ClaimedJob } from "./process";
import { heartbeat } from "./slices";

/**
 * Cola sin worker aparte (JOBS_RUNNER=inline, para la app en la nube): los trabajos corren dentro de
 * la propia app, después de responder. Una función dura como mucho 300 s, así que la generación va
 * por tramos y cada tramo pide el siguiente. En local se sigue usando `npm run worker`.
 */
const RUN_MS = { claimBefore: 60_000, startBefore: 95_000, stopAt: 280_000 } as const;

export function inlineJobs(env: Record<string, string | undefined> = process.env): boolean {
  return env.JOBS_RUNNER === "inline";
}

/** Tras responder, atiende la cola. No hace nada si hay un worker aparte. */
export function kickJobs(): void {
  if (inlineJobs()) after(drainJobs);
}

export async function drainJobs(): Promise<void> {
  const t0 = Date.now();
  try {
    const db = createAdminClient();
    while (Date.now() - t0 < RUN_MS.claimBefore) {
      const { data, error } = await db.rpc("claim_job");
      const job = (Array.isArray(data) ? data[0] : null) as ClaimedJob | null;
      if (error || !job) return;
      const beat = setInterval(() => void heartbeat(db, job.id).catch(() => undefined), HEARTBEAT_MS);
      const result = await processJob(db, job, {
        llm: createLlm(),
        ingest: {
          scan: scanConfigFromEnv(),
          extract: (file, limits, o) =>
            extractInSandbox(file, limits, { ...o, childPath: join(process.cwd(), "dist", "sandbox-child.mjs"), useTsx: false }),
        },
        ocrChild: join(process.cwd(), "dist", "ocr-child.mjs"),
        slice: { startBefore: t0 + RUN_MS.startBefore, stopAt: t0 + RUN_MS.stopAt },
      }).finally(() => clearInterval(beat));
      if (result === "tramo") break;
    }
    // Quedó trabajo: se pide otro tramo. Si esto falla, lo retoma la consulta de estado de la pantalla.
    await requestRun();
  } catch {
    log("error", { event: "inline_jobs_failed", duration_ms: Date.now() - t0 });
  }
}

async function requestRun(): Promise<void> {
  const { SITE_URL, CRON_SECRET } = process.env;
  if (!SITE_URL || !CRON_SECRET) return;
  await fetch(`${SITE_URL}/api/jobs/run`, {
    headers: { authorization: `Bearer ${CRON_SECRET}` },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
}

/** Solo la propia app y la tarea diaria conocen CRON_SECRET. */
export function isRunnerRequest(header: string | null, secret = process.env.CRON_SECRET): boolean {
  if (!secret || secret.length < 32 || !header) return false;
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(header), h(`Bearer ${secret}`));
}
