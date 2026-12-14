import { enqueueGeneration } from "@/lib/generation/api";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

type Ctx = { params: Promise<{ id: string }> };

/** Pide a la IA un simulacro con el formato de los exámenes pasados (≤ 60 preguntas). 202 {job_id}. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  return enqueueGeneration(request, id, "mock", "/api/courses/[id]/mocks");
}

/** Simulacros de la materia, del más nuevo al más antiguo (sin preguntas; usa GET /api/mocks/{id}). */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  // Materia ajena o inexistente: 404 (no una lista vacía), como el resto de /api/courses/{id}.
  const { data: course, error: cErr } = await s.supabase.from("courses").select("id").eq("id", id).maybeSingle();
  if (cErr) return fromDbError(cErr, "/api/courses/[id]/mocks", s.userId);
  if (!course) return notFound();
  const { data, error } = await s.supabase
    .from("mock_exams")
    .select("id, title, time_limit_min, warnings, created_at")
    .eq("course_id", id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return fromDbError(error, "/api/courses/[id]/mocks", s.userId);
  return Response.json({ mocks: data ?? [] });
}
