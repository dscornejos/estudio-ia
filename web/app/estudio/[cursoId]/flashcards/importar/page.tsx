import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/study-ui";
import { isUuid } from "@/lib/material/api";
import { sessionOrRedirect } from "../../../session";
import { ImportDeck } from "./import-deck";

export const metadata: Metadata = { title: "Importar tarjetas · Estudiora" };

async function Import({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  const sb = await sessionOrRedirect();
  const { data: topics } = await sb.from("topics").select("id, name").eq("course_id", cursoId).order("name").limit(1000);
  return <ImportDeck courseId={cursoId} topics={topics ?? []} />;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/flashcards/importar">) {
  return (
    <Suspense fallback={<ListSkeleton label="Cargando…" />}>
      <Import params={props.params} />
    </Suspense>
  );
}
