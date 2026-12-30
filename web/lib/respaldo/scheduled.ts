import "server-only";
import { log } from "../log";
import { createAdminClient } from "../material/admin";
import { BackupError, keysFrom } from "./format";
import { runBackup } from "./run";
import { blobStore } from "./store";

/** Una función dura como mucho 300 s: se deja margen para terminar el archivo que esté subiendo. */
const STOP_MS = 200_000;

export function backupsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.BACKUP_KEY && (env.BLOB_STORE_ID || env.BLOB_READ_WRITE_TOKEN));
}

export async function runScheduledBackup(): Promise<void> {
  const t0 = Date.now();
  try {
    const r = await runBackup({ db: createAdminClient(), store: blobStore(), keys: keysFrom(process.env.BACKUP_KEY), stopAt: t0 + STOP_MS });
    log("info", { event: "backup", status: r.pending ? "faltan_archivos" : r.base, duration_ms: Date.now() - t0 });
    // Solo se pide otra vuelta si esta avanzó: si no, algo falla y se reintenta mañana.
    if (r.pending && r.uploaded) await requestNext();
  } catch (e) {
    log("error", { event: "backup_failed", error_code: e instanceof BackupError ? e.code : "inesperado", duration_ms: Date.now() - t0 });
  }
}

async function requestNext(): Promise<void> {
  const { SITE_URL, CRON_SECRET } = process.env;
  if (!SITE_URL || !CRON_SECRET) return;
  await fetch(`${SITE_URL}/api/respaldos/run`, {
    headers: { authorization: `Bearer ${CRON_SECRET}` },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
}
