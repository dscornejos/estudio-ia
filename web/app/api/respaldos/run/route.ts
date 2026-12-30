import { after, connection } from "next/server";
import { problem } from "@/lib/http/problem";
import { isRunnerRequest } from "@/lib/jobs/inline";
import { backupsEnabled, runScheduledBackup } from "@/lib/respaldo/scheduled";

/** Respaldo diario (vercel.json). También la llama la propia app para seguir si no alcanzó el tiempo. */
export async function GET(request: Request) {
  await connection();
  if (!backupsEnabled() || !isRunnerRequest(request.headers.get("authorization"))) return problem(404, "No encontrado");
  after(runScheduledBackup);
  return Response.json({ ok: true }, { status: 202 });
}
