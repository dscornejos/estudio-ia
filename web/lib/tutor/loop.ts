/**
 * Cola del tutor: bucle dentro del worker, o un turno suelto en la app en la nube (inline.ts). Va aparte del de generación para que una pregunta no espere
 * detrás de un trabajo de varios minutos.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { OwnerUsageSink } from "../generation/supabase-port";
import { metered } from "../llm/metered";
import type { LlmClient } from "../llm/types";
import { log } from "../log";
import { answerTutorMessage, type TutorJob, type TutorOutcome } from "./run";
import { tutorPort } from "./supabase-port";

const IDLE_MS = 1500;
/** claim_tutor_message() da por caído a un worker que lleva 3 min sin renovar. */
const HEARTBEAT_MS = 60_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Responde manteniendo vivo el mensaje. Si el worker se detiene, lo devuelve a la cola en vez de esperar al modelo. */
async function answerOrRelease(db: SupabaseClient, job: TutorJob, answer: Promise<TutorOutcome>, stopping: () => boolean): Promise<TutorOutcome | null> {
  const own = (values: object) =>
    db.from("tutor_messages").update(values).eq("id", job.id).eq("status", "en_curso").eq("attempts", job.attempts);
  let result: TutorOutcome | null = null;
  const finished = answer.then((r) => void (result = r));
  let beat = Date.now();
  while (!result) {
    await Promise.race([finished, sleep(1000)]);
    if (result) break;
    if (stopping()) {
      await own({ status: "pendiente", locked_at: null });
      return null;
    }
    if (Date.now() - beat > HEARTBEAT_MS) {
      beat = Date.now();
      await own({ locked_at: new Date().toISOString() });
    }
  }
  return result;
}

type Turn = "vacio" | "hecho" | "detenido";

/** Toma un mensaje de la cola y lo responde. "detenido": se devolvió a la cola porque había que parar. */
export async function runTutorOnce(db: SupabaseClient, llm: LlmClient | null, model: string, stopping: () => boolean): Promise<Turn> {
  const port = tutorPort(db);
  const { data, error } = await db.rpc("claim_tutor_message");
  const job = (Array.isArray(data) ? data[0] : null) as TutorJob | null;
  if (error || !job) return "vacio";
  const started = Date.now();
  let res: TutorOutcome | null;
  if (llm) {
    res = await answerOrRelease(db, job, answerTutorMessage(port, metered(llm, new OwnerUsageSink(db, job.owner_id)), job, model), stopping);
    if (!res) return "detenido";
  } else {
    await port.fail(job, "llm_not_configured");
    res = { status: "error", errorCode: "llm_not_configured" };
  }
  log(res.status === "hecho" ? "info" : "warn", {
    event: "tutor_message",
    job_id: job.id,
    user_id: job.owner_id,
    status: res.status,
    error_code: res.status === "error" ? res.errorCode : undefined,
    duration_ms: Date.now() - started,
  });
  return "hecho";
}

export async function runTutorLoop(db: SupabaseClient, llm: LlmClient | null, model: string, stopping: () => boolean): Promise<void> {
  while (!stopping()) {
    try {
      if ((await runTutorOnce(db, llm, model, stopping)) === "vacio") await sleep(IDLE_MS);
    } catch {
      // Un fallo aquí no debe tumbar la ingesta ni la generación, que corren en el mismo proceso.
      log("error", { event: "tutor_loop", error_code: "unexpected" });
      await sleep(IDLE_MS);
    }
  }
}
