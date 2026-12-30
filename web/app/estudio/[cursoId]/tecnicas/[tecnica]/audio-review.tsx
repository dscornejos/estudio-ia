"use client";

import Link from "next/link";
import { useCallback, useMemo } from "react";
import { Listen, type ListenCard } from "@/components/audio/listen";
import { SourceNote } from "@/components/generation/source-note";
import { btnSecondary, EmptyState } from "@/components/study-ui";
import { SessionEnd, useTechniqueSession, type TechniqueProps } from "@/components/techniques/session";
import { audioQueue } from "@/lib/study/speech";

/** Repaso por audio de un curso o de un tema; la sesión queda registrada. */
export function AudioReview({ courseId, topicId, items }: TechniqueProps) {
  const { cards, excluded } = useMemo(() => {
    const q = audioQueue(items);
    const cards: ListenCard[] = q.cards.map(({ item, ...say }) => ({
      id: item.id,
      front: item.front,
      back: item.back ?? "",
      say,
      source: <SourceNote source={item.source && !("deleted" in item.source) ? { ...item.source, quote: null } : item.source} courseId={courseId} />,
    }));
    return { cards, excluded: q.excluded };
  }, [items, courseId]);
  const { begin, finish, failed, retry } = useTechniqueSession("audio", courseId, topicId);
  const done = useCallback((heard: number) => heard > 0 && finish({ results: [], items: heard, score: null }), [finish]);

  if (cards.length === 0) {
    return (
      <EmptyState title="Aún no hay tarjetas para escuchar" action={<Link href={`/estudio/${courseId}/flashcards`} className={btnSecondary}>Ir a flashcards</Link>}>
        {excluded > 0 ? "Las que tienes llevan fórmulas o código que no se entienden al oírlos." : "Crea flashcards y vuelve a esta técnica."}
      </EmptyState>
    );
  }
  return (
    <Listen
      cards={cards}
      excluded={excluded}
      courseId={courseId}
      onStart={begin}
      onFinish={done}
      end={(heard, again) => (
        <SessionEnd title={heard === 0 ? "No escuchaste ninguna completa" : heard === 1 ? "Escuchaste 1 tarjeta" : `Escuchaste ${heard} tarjetas`} values={Array.from({ length: heard }, () => 1)} courseId={courseId} failed={failed} onRetry={retry} onAgain={again} again="Escuchar otra vez">
          <p className="max-w-prose">El audio no cambia tu calendario. Las que te costaron, repásalas en Flashcards para que vuelvan cuando toque.</p>
        </SessionEnd>
      )}
    />
  );
}
