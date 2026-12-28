import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApiTutorMessage, ApiTutorThread } from "./client";
import type { TutorMode, TutorReply } from "./types";

type MessageDb = {
  id: string;
  role: "estudiante" | "tutor";
  mode: TutorMode;
  content: string | null;
  reply: TutorReply | null;
  status: "pendiente" | "en_curso" | "hecho" | "error";
  error_code: string | null;
  card_item_id: string | null;
  created_at: string;
};

/** Conversación con nombres de archivo en las citas. RLS limita la lectura a la propia cuenta. */
export async function threadJson(
  sb: SupabaseClient,
  id: string,
): Promise<{ error: { code?: string }; body: null } | { error: null; body: ApiTutorThread | null }> {
  const { data: t, error } = await sb.from("tutor_threads").select("id, course_id, study_item_id, title").eq("id", id).maybeSingle();
  if (error) return { error, body: null };
  if (!t) return { error: null, body: null };
  const { data, error: e2 } = await sb
    .from("tutor_messages")
    .select("id, role, mode, content, reply, status, error_code, card_item_id, created_at")
    .eq("thread_id", id)
    .order("seq", { ascending: false })
    .limit(200);
  if (e2) return { error: e2, body: null };
  const rows = ((data ?? []) as MessageDb[]).reverse();

  const ids = new Set<string>();
  for (const r of rows) {
    for (const c of r.reply?.citations ?? []) if (!("deleted" in c)) ids.add(c.upload_id);
    for (const l of r.reply?.look_at ?? []) ids.add(l.upload_id);
  }
  const names = new Map<string, string>();
  if (ids.size) {
    const { data: ups } = await sb.from("uploads").select("id, file_name").in("id", [...ids]);
    for (const u of ups ?? []) names.set(u.id, u.file_name);
  }

  const { data: item } = t.study_item_id
    ? await sb.from("study_items").select("id, type, body").eq("id", t.study_item_id).maybeSingle()
    : { data: null };

  const messages: ApiTutorMessage[] = rows.map((r) => ({
    id: r.id,
    role: r.role,
    mode: r.mode,
    text: r.content,
    status: r.status,
    error_code: r.error_code,
    card_saved: r.card_item_id !== null,
    created_at: r.created_at,
    reply: r.reply && {
      ...r.reply,
      citations: r.reply.citations.map((c) =>
        "deleted" in c ? c : { upload_id: c.upload_id, file_name: names.get(c.upload_id) ?? "", page: c.page, quote: c.quote },
      ),
      // Un archivo borrado desaparece de las sugerencias.
      look_at: r.reply.look_at.flatMap((l) => (names.has(l.upload_id) ? [{ ...l, file_name: names.get(l.upload_id)! }] : [])),
    },
  }));
  return { error: null, body: { id: t.id, course_id: t.course_id, item: item && { id: item.id, type: item.type, front: (item.body as { front?: string }).front ?? "" }, title: t.title, messages } };
}
