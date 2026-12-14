import { enqueueGeneration } from "@/lib/generation/api";

type Ctx = { params: Promise<{ id: string }> };

/** Pide a la IA flashcards del material de la materia (≤ 50). 202 {job_id}. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  return enqueueGeneration(request, id, "flashcards", "/api/courses/[id]/flashcards");
}
