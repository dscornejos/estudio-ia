import "server-only";
import { after } from "next/server";
import { modelRoles } from "../llm/models";
import { createLlm } from "../llm/provider";
import { log } from "../log";
import { createAdminClient } from "../material/admin";
import { runTutorOnce } from "./loop";

/** Una función en la nube dura como mucho 300 s: antes de ese límite el mensaje vuelve a la cola. */
const STOP_AT_MS = 280_000;

/** Sin worker aparte (JOBS_RUNNER=inline), la propia app responde después de contestar la petición. */
export function kickTutor(): void {
  if (process.env.JOBS_RUNNER !== "inline") return;
  after(async () => {
    const t0 = Date.now();
    try {
      await runTutorOnce(createAdminClient(), createLlm(), modelRoles().generation, () => Date.now() - t0 > STOP_AT_MS);
    } catch {
      log("error", { event: "tutor_inline", error_code: "unexpected", duration_ms: Date.now() - t0 });
    }
  });
}
