import { enqueueGeneration } from "@/lib/generation/api";

type Ctx = { params: Promise<{ id: string }> };

/** Pide a la IA un simulacro con el formato de los exámenes pasados (≤ 60 preguntas). 202 {job_id}. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  return enqueueGeneration(request, id, "mock", "/api/courses/[id]/mocks");
}
