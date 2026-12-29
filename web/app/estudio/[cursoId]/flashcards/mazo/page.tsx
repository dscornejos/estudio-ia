import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/study-ui";
import { isUuid } from "@/lib/material/api";
import { sessionOrRedirect } from "../../../session";
import { DeckManager } from "./deck-manager";

export const metadata: Metadata = { title: "Mis tarjetas · Estudiora" };

async function Deck({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  const sb = await sessionOrRedirect();
  const { data: topics } = await sb.from("topics").select("id, name").eq("course_id", cursoId).order("name").limit(1000);
  return <DeckManager courseId={cursoId} topics={topics ?? []} />;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/flashcards/mazo">) {
  return (
    <Suspense fallback={<ListSkeleton label="Cargando tarjetas…" />}>
      <Deck params={props.params} />
    </Suspense>
  );
}
