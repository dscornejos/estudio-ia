import { problem } from "@/lib/http/problem";
import { log } from "@/lib/log";
import { COURSE_COLUMNS, fromDbError, readJson, requireSession } from "@/lib/material/api";
import { createCourseSchema, fieldErrors } from "@/lib/material/schemas";

const ROUTE = "/api/courses";

export async function GET() {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const { data, error } = await s.supabase.from("courses").select(COURSE_COLUMNS).order("created_at", { ascending: false });
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ courses: data });
}

export async function POST(request: Request) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const parsed = createCourseSchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", fieldErrors(parsed.error));
  const { exam_date, ...fields } = parsed.data;
  const { data, error } = await s.supabase.from("courses").insert(fields).select(COURSE_COLUMNS).single();
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (!exam_date) return Response.json({ course: data }, { status: 201 });
  // La base solo deja poner la fecha al actualizar. Si fallara, el curso ya existe y la fecha se pone dentro.
  const dated = await s.supabase.from("courses").update({ exam_date }).eq("id", data.id).select(COURSE_COLUMNS).maybeSingle();
  if (dated.error) log("warn", { event: "course_exam_date_failed", route: ROUTE, user_id: s.userId });
  return Response.json({ course: dated.data ?? data }, { status: 201 });
}
