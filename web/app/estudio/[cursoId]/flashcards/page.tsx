import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { btnSecondary, EmptyState, ListSkeleton } from "@/components/study-ui";
import { isUuid } from "@/lib/material/api";
import { dueCards, studyPreferences } from "@/lib/study/queries";
import { sessionOrRedirect } from "../../session";
import { FocusMode } from "./focus-mode";
import { GenerateButton } from "./generate-button";
import { ReviewSession, type ReviewCard } from "./review-session";

export const metadata: Metadata = { title: "Flashcards · Estudiora" };

async function Due({ params, searchParams }: { params: Promise<{ cursoId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { cursoId } = await params;
  const practice = (await searchParams).practica === "1";
  if (!isUuid(cursoId)) notFound();
  const sb = await sessionOrRedirect();
  const prefs = await studyPreferences(sb);
  const r = await dueCards(sb, cursoId, prefs.daily_cards, practice);
  if ("error" in r) {
    return <EmptyState title="No pudimos cargar tus tarjetas">Recarga la página en un momento.</EmptyState>;
  }
  const { count: owned } = await sb.from("card_schedule").select("study_item_id", { count: "exact", head: true }).eq("course_id", cursoId);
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
        owned ? (
          <EmptyState
            title="Estás al día con tus repasos"
            action={<Link href={`/estudio/${cursoId}/flashcards?practica=1`} className={btnSecondary}>Practicar igual</Link>}
          >
            Volverán a salir cuando toque. Si tienes el examen cerca, puedes practicar las menos afianzadas sin cambiar tu calendario.
          </EmptyState>
        ) : (
          <EmptyState title="Aún no tienes tarjetas">Genera tarjetas a partir de tu material y empieza a repasar.</EmptyState>
        )
      ) : (
        <>
        <FocusMode />
        <ReviewSession key={`${practice}-${cards.map((c) => c.id).join()}`} practiceOnly={practice} cards={cards} total={r.total} courseId={cursoId} />
        </>
      )}
      <div data-chrome className="flex flex-col gap-4">
      <GenerateButton courseId={cursoId} reviewing={cards.length > 0} label={cards.length === 0 ? "Generar flashcards" : "Generar más flashcards"} />
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Repasas hasta {prefs.daily_cards} por sesión.{" "}
        <Link href="/cuenta#preferencias" className="underline underline-offset-2">Cambiar mis preferencias</Link>
      </p>
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/estudio/[cursoId]/flashcards">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4">
      <h2 id="t" className="text-lg font-semibold">Repaso de hoy</h2>
      <Suspense fallback={<ListSkeleton label="Cargando tarjetas…" />}>
        <Due params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </section>
  );
}
