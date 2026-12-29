import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

const ROUTE = "/api/courses/[id]/jobs";
type Ctx = { params: Promise<{ id: string }> };

const kindSchema = z.enum(["plan", "flashcards", "exercises", "mock", "sheet"]);

/** Generación activa de un tipo, si la hay: permite retomar el progreso al volver a la página. */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const kind = kindSchema.safeParse(new URL(request.url).searchParams.get("kind"));
  if (!kind.success) return problem(422, "Datos inválidos", "kind debe ser plan, flashcards, exercises, mock o sheet.");
  // RLS: de una materia ajena no se ve ningún trabajo.
  const { data, error } = await s.supabase
    .from("jobs")
    .select("id")
    .eq("course_id", id)
    .eq("kind", kind.data)
    .in("status", ["pendiente", "en_curso"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ job_id: data?.id ?? null }, { headers: { "cache-control": "no-store" } });
}
