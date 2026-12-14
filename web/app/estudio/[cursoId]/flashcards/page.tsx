import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EmptyState, ListSkeleton } from "@/components/study-ui";
import { isUuid } from "@/lib/material/api";
import { dueCards, studyPreferences } from "@/lib/study/queries";
import { sessionOrRedirect } from "../../session";
import { GenerateButton } from "./generate-button";
import { ReviewSession, type ReviewCard } from "./review-session";

export const metadata: Metadata = { title: "Flashcards · Estudiora" };

async function Due({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  const sb = await sessionOrRedirect();
  const prefs = await studyPreferences(sb);
  const r = await dueCards(sb, cursoId, prefs.daily_cards);
  if ("error" in r) {
    return <EmptyState title="No pudimos cargar tus tarjetas">Recarga la página en un momento.</EmptyState>;
  }
  const cards: ReviewCard[] = r.cards.map((c) => ({
    id: c.id,
    front: c.front,
    back: c.back ?? "",
    topic: c.topic,
    source: !c.source || "deleted" in c.source ? null : { fileName: c.source.file_name ?? "", page: c.source.page ?? 0 },
  }));
  return (
    <>
      {cards.length === 0 ? (
        <EmptyState title="No tienes tarjetas para hoy">
          Genera tarjetas a partir de tu material. Si ya las tienes, vuelve cuando toque repasar.
        </EmptyState>
      ) : (
        <ReviewSession key={cards.map((c) => c.id).join()} cards={cards} total={r.total} courseId={cursoId} />
      )}
      <GenerateButton courseId={cursoId} label={cards.length === 0 ? "Generar flashcards" : "Generar más flashcards"} />
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Repasas hasta {prefs.daily_cards} por sesión.{" "}
        <Link href="/cuenta#preferencias" className="underline underline-offset-2">Cambiar mis preferencias</Link>
      </p>
    </>
  );
}

export default function Page(props: PageProps<"/estudio/[cursoId]/flashcards">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4">
      <h2 id="t" className="text-lg font-semibold">Repaso de hoy</h2>
      <Suspense fallback={<ListSkeleton label="Cargando tarjetas…" />}>
        <Due params={props.params} />
      </Suspense>
    </section>
  );
}
