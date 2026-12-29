import { problem } from "@/lib/http/problem";
import { createAdminClient, DIAGRAM_BUCKET } from "@/lib/material/admin";
import { fromDbError, isUuid, notFound, requireSession } from "@/lib/material/api";

const ROUTE = "/api/diagrams/[id]/image";
type Ctx = { params: Promise<{ id: string }> };

/** La imagen, tras comprobar el dueño con la sesión (RLS). Nunca cambia: el navegador la guarda. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await requireSession();
  if (s instanceof Response) return s;
  if (!isUuid(id)) return notFound();
  const { data, error } = await s.supabase.from("diagrams").select("object_key").eq("id", id).maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (!data) return notFound();
  const file = await createAdminClient().storage.from(DIAGRAM_BUCKET).download(data.object_key as string);
  if (file.error || !file.data) return problem(503, "No se pudo cargar la imagen");
  return new Response(file.data.stream(), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" } });
}
