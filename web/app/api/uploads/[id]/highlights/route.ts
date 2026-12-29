import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { HIGHLIGHT_COLUMNS, HIGHLIGHT_KINDS, MAX_HIGHLIGHT } from "@/lib/reader/types";

const ROUTE = "/api/uploads/[id]/highlights";
type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z
  .object({ page: z.number().int().min(1), start: z.number().int().min(0), end: z.number().int().min(1), kind: z.enum(HIGHLIGHT_KINDS) })
  .strict()
  .refine((b) => b.end > b.start && b.end - b.start <= MAX_HIGHLIGHT);

/** Subrayados de un archivo, en orden de lectura. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data: upload } = await s.supabase.from("uploads").select("id").eq("id", id).maybeSingle();
  if (!upload) return notFound();
  const highlights: unknown[] = [];
  // La base entrega 1000 filas por consulta y una cuenta admite 10 000 subrayados.
  for (let from = 0; from < 10_000; from += 1000) {
    const { data, error } = await s.supabase
      .from("highlights")
      .select(HIGHLIGHT_COLUMNS)
      .eq("upload_id", id)
      .order("page")
      .order("start_at")
      .order("id")
      .range(from, from + 999);
    if (error) return fromDbError(error, ROUTE, s.userId);
    highlights.push(...data);
    if (data.length < 1000) break;
  }
  return Response.json({ highlights });
}

/** Subraya un fragmento. start y end cuentan caracteres Unicode del texto de la página; la cita la copia la base. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", `Subraya un fragmento de hasta ${MAX_HIGHLIGHT} caracteres.`);
  const b = parsed.data;
  const { data, error } = await s.supabase
    .rpc("create_highlight", { p_upload_id: id, p_page: b.page, p_start: b.start, p_end: b.end, p_kind: b.kind })
    .select(HIGHLIGHT_COLUMNS)
    .single();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ highlight: data }, { status: 201 });
}
