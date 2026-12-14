import { problem } from "@/lib/http/problem";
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
  const { data, error } = await s.supabase.from("courses").insert(parsed.data).select(COURSE_COLUMNS).single();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ course: data }, { status: 201 });
}
