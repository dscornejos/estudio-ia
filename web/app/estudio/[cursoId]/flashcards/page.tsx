import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/study-ui";
import { repo } from "@/lib/study/mock-data";
import { ReviewSession } from "./review-session";

export const metadata: Metadata = { title: "Flashcards · Estudio IA" };

async function Due({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  const cards = await repo.listDueCards(cursoId);
  if (cards.length === 0) {
    return <EmptyState title="No tienes tarjetas para hoy">Cuando subas material podrás generar más tarjetas de un tema.</EmptyState>;
  }
  return <ReviewSession cards={cards} />;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/flashcards">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4">
      <h2 id="t" className="text-lg font-semibold">Repaso de hoy</h2>
      <Suspense fallback={<p role="status">Cargando tarjetas…</p>}>
        <Due params={props.params} />
      </Suspense>
    </section>
  );
}
