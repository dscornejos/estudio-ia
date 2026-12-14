import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";
import { courseExists, courseProgress } from "@/lib/study/queries";

const ROUTE = "/api/courses/[id]/progress";
type Ctx = { params: Promise<{ id: string }> };

/** Dominio por tema (tarjetas y simulacros), próximos repasos a 7 días y últimos simulacros. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  if (!(await courseExists(s.supabase, id))) return notFound();
  const r = await courseProgress(s.supabase, id);
  if ("error" in r) return fromDbError(r.error, ROUTE, s.userId);
  return Response.json(r);
}
