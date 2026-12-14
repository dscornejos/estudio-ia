import { enqueueGeneration } from "@/lib/generation/api";

type Ctx = { params: Promise<{ id: string }> };

/** Pide a la IA ejercicios con solución paso a paso (≤ 20). 202 {job_id}. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  return enqueueGeneration(request, id, "exercises", "/api/courses/[id]/exercises");
}
