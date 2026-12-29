import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, isUuid, notFound, readJson, requireSession } from "@/lib/material/api";
import { HIGHLIGHT_COLUMNS, HIGHLIGHT_KINDS, MAX_NOTE } from "@/lib/reader/types";

const ROUTE = "/api/highlights/[id]";
type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z
  .object({ kind: z.enum(HIGHLIGHT_KINDS).optional(), note: z.string().trim().max(MAX_NOTE).optional() })
  .strict()
  .refine((b) => b.kind !== undefined || b.note !== undefined);

/** Cambia el tipo o la nota de un subrayado propio. */
export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos", `La nota admite hasta ${MAX_NOTE} caracteres.`);
  const { data, error } = await s.supabase.from("highlights").update(parsed.data).eq("id", id).select(HIGHLIGHT_COLUMNS).maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? Response.json({ highlight: data }) : notFound();
}

/** Quita un subrayado con su nota. Las flashcards creadas desde él se conservan. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase.from("highlights").delete().eq("id", id).select("id").maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  return data ? new Response(null, { status: 204 }) : notFound();
}
