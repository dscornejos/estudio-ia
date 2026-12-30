"use client";

import { useMemo } from "react";
import { Listen, type ListenCard } from "@/components/audio/listen";
import { btnPrimary, card, EmptyState, muted } from "@/components/study-ui";
import type { DueDeck } from "@/lib/offline/decks";
import { spokenCard } from "@/lib/study/speech";

/** Escuchar las tarjetas guardadas en el dispositivo: sirve sin señal y no cambia el calendario. */
export function ListenDeck({ deck }: { deck: DueDeck }) {
  const cards = useMemo(
    () =>
      deck.cards.flatMap((c): ListenCard[] => {
        const say = spokenCard(c.front, c.back);
        return say ? [{ id: c.id, front: c.front, back: c.back, say }] : [];
      }),
    [deck],
  );
  if (cards.length === 0) {
    return <EmptyState title="Estas tarjetas no se pueden leer en voz alta">Llevan fórmulas o código que no se entienden al oírlos. Repásalas en pantalla.</EmptyState>;
  }
  return (
    <Listen
      cards={cards}
      excluded={deck.cards.length - cards.length}
      courseId={deck.id}
      end={(heard, again) => (
        <div className={`${card} flex flex-col items-start gap-4 p-5`}>
          <p role="status" className="text-xl font-bold">{heard === 1 ? "Escuchaste 1 tarjeta" : `Escuchaste ${heard} tarjetas`}</p>
          <p className={muted}>El audio no cambia tu calendario.</p>
          <button type="button" className={btnPrimary} onClick={again}>Escuchar otra vez</button>
        </div>
      )}
    />
  );
}
