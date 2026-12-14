"use client";

import { useEffect, useRef, useState } from "react";
import { btnPrimary, btnSecondary, CitationChip, EmptyState, ProgressBar } from "@/components/study-ui";
import { INITIAL_STATE, intervalLabel, schedule } from "@/lib/study/scheduler";
import type { Flashcard, Grade } from "@/lib/study/types";

const GRADES: { grade: Grade; key: string; label: string }[] = [
  { grade: "again", key: "1", label: "Otra vez" },
  { grade: "hard", key: "2", label: "Difícil" },
  { grade: "good", key: "3", label: "Bien" },
  { grade: "easy", key: "4", label: "Fácil" },
];

export function ReviewSession({ cards }: { cards: Flashcard[] }) {
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const [log, setLog] = useState<{ grade: Grade; days: number }[]>([]);
  const showRef = useRef<HTMLButtonElement>(null);
  const done = index >= cards.length;

  // Atajos de teclado: espacio muestra la respuesta, 1-4 califica.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (done || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!shown && e.key === " " && document.activeElement?.tagName !== "BUTTON") {
        e.preventDefault();
        setShown(true);
      }
      const g = GRADES.find((x) => x.key === e.key);
      if (shown && g) grade(g.grade);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Tras calificar, el foco vuelve al botón "Mostrar respuesta" de la siguiente tarjeta.
  useEffect(() => {
    if (!shown) showRef.current?.focus();
  }, [index, shown]);

  function grade(g: Grade) {
    const next = schedule(INITIAL_STATE, g); // mock: cada tarjeta parte de estado inicial
    setLog((l) => [...l, { grade: g, days: next.intervalDays }]);
    setShown(false);
    setIndex((i) => i + 1);
  }

  if (done) {
    const again = log.filter((l) => l.grade === "again").length;
    return (
      <div role="status">
        <EmptyState title="Terminaste el repaso de hoy">
          Repasaste {cards.length} tarjetas; {again === 0 ? "ninguna" : again} para repetir pronto. Vuelve mañana.
        </EmptyState>
      </div>
    );
  }

  const card = cards[index];
  return (
    <div className="flex flex-col gap-4">
      <ProgressBar value={index} max={cards.length} label="Progreso del repaso" />
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Tarjeta {index + 1} de {cards.length} · {card.topic}</p>
      <article aria-label={`Tarjeta ${index + 1}`} className="flex min-h-48 flex-col gap-4 rounded-lg border border-zinc-300 p-6 dark:border-zinc-700">
        <p className="text-lg">{card.front}</p>
        <div aria-live="polite">
          {shown && (
            <div className="flex flex-col gap-2 border-t border-zinc-300 pt-4 dark:border-zinc-700">
              <p className="sr-only">Respuesta</p>
              <p className="text-lg font-medium">{card.back}</p>
              <CitationChip source={card.source} />
            </div>
          )}
        </div>
      </article>
      {!shown ? (
        <button ref={showRef} type="button" className={btnPrimary} onClick={() => setShown(true)}>
          Mostrar respuesta <span className="text-sm opacity-80">(espacio)</span>
        </button>
      ) : (
        <div role="group" aria-label="¿Qué tan bien la recordaste?" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {GRADES.map((g) => (
            <button key={g.grade} type="button" className={btnSecondary} onClick={() => grade(g.grade)}>
              {g.label} <span className="text-sm text-zinc-600 dark:text-zinc-400">({g.key})</span>
              <span className="block text-xs font-normal text-zinc-600 dark:text-zinc-400">{intervalLabel(schedule(INITIAL_STATE, g.grade).intervalDays)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
