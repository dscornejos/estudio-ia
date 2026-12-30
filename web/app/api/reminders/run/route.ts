import { connection } from "next/server";
import { problem } from "@/lib/http/problem";
import { isRunnerRequest } from "@/lib/jobs/inline";
import { log } from "@/lib/log";
import { createAdminClient } from "@/lib/material/admin";
import { reminderConfig, runReminders } from "@/lib/reminders/send";

/** La llama el reloj de la base (ping_reminders) con el secreto guardado en reminder_config. */
export async function POST(request: Request) {
  await connection();
  const header = request.headers.get("authorization");
  if (!header) return problem(404, "No encontrado");
  const admin = createAdminClient();
  const config = await reminderConfig(admin);
  if (!isRunnerRequest(header, config.cron_secret)) return problem(404, "No encontrado");
  const t0 = Date.now();
  const total = await runReminders(admin, config);
  log(total.failed ? "warn" : "info", { event: "reminders_run", status: total.sent, error_code: total.failed, duration_ms: Date.now() - t0 });
  return Response.json(total);
}
