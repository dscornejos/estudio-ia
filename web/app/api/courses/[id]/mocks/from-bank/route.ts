import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";

const ROUTE = "/api/courses/[id]/mocks/from-bank";
type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({ source: z.enum(["errores", "flojos", "mezcla"]), count: z.int().min(3).max(60).default(20) }).strict();

const EMPTY = {
  errores: "Necesitas al menos 3 errores en tu cuaderno.",
  flojos: "Necesitas al menos 3 preguntas de temas que se te resisten.",
  mezcla: "Necesitas al menos 3 preguntas generadas en este curso.",
} as const;

/** Arma un simulacro con preguntas que ya existen, sin gastar IA. 201 {id}; 409 si hay menos de 3. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", "source: errores, flojos o mezcla; count: de 3 a 60.");
  const { data, error } = await s.supabase.rpc("create_bank_mock", { p_course_id: id, p_source: parsed.data.source, p_count: parsed.data.count });
  if (error?.code === "EI409") return problem(409, "Aún no hay suficientes preguntas", EMPTY[parsed.data.source]);
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ id: data }, { status: 201, headers: { location: `/api/mocks/${data}` } });
}
