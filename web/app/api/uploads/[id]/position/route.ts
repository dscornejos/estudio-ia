import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";

type Ctx = { params: Promise<{ id: string }> };
const bodySchema = z.object({ page: z.number().int().min(1) }).strict();

/** Guarda la página donde se quedó leyendo. */
export async function PUT(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", "page");
  const { error } = await s.supabase.rpc("save_reading_position", { p_upload_id: id, p_page: parsed.data.page });
  if (error) return fromDbError(error, "/api/uploads/[id]/position", s.userId);
  return new Response(null, { status: 204 });
}
