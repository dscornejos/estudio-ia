import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

const ROUTE = "/api/mocks/[id]/attempts";
type Ctx = { params: Promise<{ id: string }> };

/** Inicia un intento del simulacro. 201 {id, mock_exam_id, started_at}; las respuestas se envían con PUT /api/attempts/{id}. */
export async function POST(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data: mock, error: mErr } = await s.supabase.from("mock_exams").select("id").eq("id", id).maybeSingle();
  if (mErr) return fromDbError(mErr, ROUTE, s.userId);
  if (!mock) return notFound();
  const { data, error } = await s.supabase
    .from("mock_attempts")
    .insert({ mock_exam_id: id })
    .select("id, mock_exam_id, started_at")
    .single();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json(data, { status: 201, headers: { location: `/api/attempts/${data.id}` } });
}

/** Intentos del simulacro, del más nuevo al más antiguo. submitted_at null = sin entregar. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data: mock, error: mErr } = await s.supabase.from("mock_exams").select("id").eq("id", id).maybeSingle();
  if (mErr) return fromDbError(mErr, ROUTE, s.userId);
  if (!mock) return notFound();
  const { data, error } = await s.supabase
    .from("mock_attempts")
    .select("id, started_at, submitted_at, score, max_score, late")
    .eq("mock_exam_id", id)
    .order("started_at", { ascending: false })
    .limit(20);
  if (error) return fromDbError(error, ROUTE, s.userId);
  const num = (v: unknown) => (v === null ? null : Number(v));
  // La hora del servidor permite retomar el cronómetro aunque el reloj del equipo esté mal.
  return Response.json({ now: new Date().toISOString(), attempts: (data ?? []).map((a) => ({ ...a, score: num(a.score), max_score: num(a.max_score) })) });
}
