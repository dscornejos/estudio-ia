import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { btnSecondary, EmptyState, ListSkeleton } from "@/components/study-ui";
import { isUuid } from "@/lib/material/api";
import { tutorDraft } from "@/lib/reader/anchor";
import { MAX_MESSAGE_CHARS } from "@/lib/tutor/types";
import { sessionOrRedirect } from "../../session";
import { TutorChat, type FocusItem } from "./tutor-chat";

export const metadata: Metadata = { title: "Tutor · Estudiora" };

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

async function Body({ params, searchParams }: { params: Promise<{ cursoId: string }>; searchParams: Search }) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  const q = await searchParams;
  const itemId = one(q.item);
  const threadId = one(q.hilo);
  const sb = await sessionOrRedirect();
  const highlightId = one(q.subrayado);
  const [ready, threads, item, highlight] = await Promise.all([
    sb.from("uploads").select("id", { count: "exact", head: true }).eq("course_id", cursoId).eq("status", "listo"),
    sb.from("tutor_threads").select("id", { count: "exact", head: true }).eq("course_id", cursoId),
    isUuid(itemId) ? sb.from("study_items").select("id, type, body").eq("id", itemId).eq("course_id", cursoId).maybeSingle() : null,
    isUuid(highlightId) ? sb.from("highlights").select("quote, note, page, uploads(file_name)").eq("id", highlightId).eq("course_id", cursoId).maybeSingle() : null,
  ]);
  const noMaterial = !ready.error && !ready.count;
  if (noMaterial && !threads.count) {
    return (
      <EmptyState title="El tutor necesita tu material" action={<Link href={`/estudio/${cursoId}/material`} className={btnSecondary}>Subir material</Link>}>
        Responde solo con lo que subas a este curso y te dice en qué página está.
      </EmptyState>
    );
  }
  let focus: FocusItem | null = null;
  if (item?.data) {
    const body = item.data.body as { front?: string; back?: string; options?: string[] };
    const options = body.options ?? [];
    const chosen = /^\d$/.test(one(q.opcion)) ? (options[Number(one(q.opcion))] ?? null) : null;
    focus = { id: item.data.id, type: item.data.type, front: body.front ?? "", chosen: chosen === null ? null : { text: chosen, right: chosen === body.back } };
  }
  // Desde un subrayado del lector: el mensaje queda escrito, sin enviar.
  const h = highlight?.data as unknown as { quote: string; note: string; page: number; uploads: { file_name: string } | null } | null | undefined;
  const draft = h ? tutorDraft(h, h.uploads?.file_name ?? "mi material", MAX_MESSAGE_CHARS) : "";
  return <TutorChat key={`${itemId}-${threadId}-${highlightId}-${draft}`} draft={draft} courseId={cursoId} canAsk={!noMaterial} focus={focus} initialThread={isUuid(threadId) ? threadId : null} />;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/tutor">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4 sm:gap-6">
      <h2 id="t" className="text-2xl font-bold">Tutor</h2>
      <Suspense fallback={<ListSkeleton label="Cargando el tutor…" />}>
        <Body params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </section>
  );
}
