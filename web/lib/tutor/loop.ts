/**
 * Bucle del tutor dentro del worker. Va aparte del de generación para que una pregunta no espere
 * detrás de un trabajo de varios minutos.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { OwnerUsageSink } from "../generation/supabase-port";
import { metered } from "../llm/metered";
import type { LlmClient } from "../llm/types";
import { log } from "../log";
import { answerTutorMessage, type TutorJob } from "./run";
import { tutorPort } from "./supabase-port";

const IDLE_MS = 1500;

export async function runTutorLoop(db: SupabaseClient, llm: LlmClient | null, model: string, stopping: () => boolean): Promise<void> {
  const port = tutorPort(db);
  while (!stopping()) {
    try {
      const { data, error } = await db.rpc("claim_tutor_message");
      const job = (Array.isArray(data) ? data[0] : null) as TutorJob | null;
      if (error || !job) {
        await new Promise((r) => setTimeout(r, IDLE_MS));
        continue;
      }
      const started = Date.now();
      let res: Awaited<ReturnType<typeof answerTutorMessage>>;
      if (llm) {
        res = await answerTutorMessage(port, metered(llm, new OwnerUsageSink(db, job.owner_id)), job, model);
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
    } catch {
      // Un fallo aquí no debe tumbar la ingesta ni la generación, que corren en el mismo proceso.
      log("error", { event: "tutor_loop", error_code: "unexpected" });
      await new Promise((r) => setTimeout(r, IDLE_MS));
    }
  }
}
