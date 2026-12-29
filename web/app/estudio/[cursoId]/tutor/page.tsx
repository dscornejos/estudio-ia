import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/study-ui";
import { FirstMaterial } from "@/components/study/first-material";
import { isUuid } from "@/lib/material/api";
import { courseStage } from "@/lib/study/course-stage-query";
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
  const [ready, threads, item] = await Promise.all([
    sb.from("uploads").select("id", { count: "exact", head: true }).eq("course_id", cursoId).eq("status", "listo"),
    sb.from("tutor_threads").select("id", { count: "exact", head: true }).eq("course_id", cursoId),
    isUuid(itemId) ? sb.from("study_items").select("id, type, body").eq("id", itemId).eq("course_id", cursoId).maybeSingle() : null,
  ]);
  const noMaterial = !ready.error && !ready.count;
  if (noMaterial && !threads.count) {
    const stage = await courseStage(cursoId);
    return <FirstMaterial section="tutor" courseId={cursoId} stage={stage === "listo" ? "vacio" : stage} />;
  }
  let focus: FocusItem | null = null;
  if (item?.data) {
    const body = item.data.body as { front?: string; back?: string; options?: string[] };
    const options = body.options ?? [];
    const chosen = /^\d$/.test(one(q.opcion)) ? (options[Number(one(q.opcion))] ?? null) : null;
    focus = { id: item.data.id, type: item.data.type, front: body.front ?? "", chosen: chosen === null ? null : { text: chosen, right: chosen === body.back } };
  }
  return <TutorChat key={`${itemId}-${threadId}`} courseId={cursoId} canAsk={!noMaterial} focus={focus} initialThread={isUuid(threadId) ? threadId : null} />;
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
