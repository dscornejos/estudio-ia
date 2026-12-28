/** Ciclo del worker: toma un trabajo, lo corre con latidos y sigue. Un fallo nunca lo detiene. */

/** Cada cuánto se avisa que el trabajo sigue vivo; claim_job retoma una generación tras 5 min sin latido. */
export const HEARTBEAT_MS = 60_000;

export type LoopOptions<J extends { id: string }> = {
  claim: () => Promise<J | null>;
  run: (job: J) => Promise<void>;
  heartbeat: (jobId: string) => Promise<void>;
  stopping: () => boolean;
  onError: (event: "claim_failed" | "job_crashed", jobId?: string) => void;
  /** Trabajos en marcha en este proceso, compartido entre ciclos. */
  running: Set<string>;
  idleMs: number;
};

export async function workLoop<J extends { id: string }>(o: LoopOptions<J>): Promise<void> {
  const rest = () => new Promise<void>((r) => setTimeout(r, o.idleMs));
  while (!o.stopping()) {
    let job: J | null;
    try {
      job = await o.claim();
    } catch {
      o.onError("claim_failed");
      await rest();
      continue;
    }
    // Si el equipo estuvo suspendido, la base pudo dar por caído un trabajo que aquí sigue corriendo.
    if (!job || o.running.has(job.id)) {
      await rest();
      continue;
    }
    const { id } = job;
    o.running.add(id);
    const beat = setInterval(() => void o.heartbeat(id).catch(() => undefined), HEARTBEAT_MS);
    try {
      await o.run(job);
    } catch {
      o.onError("job_crashed", id);
    } finally {
      clearInterval(beat);
      o.running.delete(id);
    }
  }
}
