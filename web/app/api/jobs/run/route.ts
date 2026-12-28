import { connection } from "next/server";
import { problem } from "@/lib/http/problem";
import { cleanupStaging } from "@/lib/ingest/cleanup";
import { inlineJobs, isRunnerRequest, kickJobs } from "@/lib/jobs/inline";
import { createAdminClient } from "@/lib/material/admin";

/**
 * Atiende la cola cuando no hay worker aparte. La llaman la propia app (tramo siguiente) y la tarea
 * diaria de vercel.json (con ?limpiar=1: borra subidas abandonadas y retoma lo pendiente).
 */
export async function GET(request: Request) {
  await connection();
  if (!inlineJobs() || !isRunnerRequest(request.headers.get("authorization"))) return problem(404, "No encontrado");
  if (new URL(request.url).searchParams.has("limpiar")) await cleanupStaging(createAdminClient()).catch(() => 0);
  kickJobs();
  return Response.json({ ok: true }, { status: 202 });
}
