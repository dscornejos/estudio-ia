import { connection } from "next/server";
import { checkServerEnv } from "@/lib/env";
import { problem } from "@/lib/http/problem";

/**
 * Estado de la app para personas, monitores y agentes (capacidad `status` de ads.yaml).
 * Nunca devuelve valores de configuración, solo qué falta.
 */
export async function GET() {
  await connection(); // se evalúa en cada request, nunca en el build
  try {
    const check = checkServerEnv();
    return Response.json({
      status: check.ok ? "ok" : "degraded",
      service: "estudio-ia",
      missing_config: check.ok ? [] : check.missing,
    });
  } catch {
    return problem(500, "Error interno");
  }
}
