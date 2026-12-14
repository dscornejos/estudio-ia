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
