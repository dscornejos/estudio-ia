"use client";

import { MathText } from "@/components/math-text";
import { useEffect, useRef, useState } from "react";
import { btnPrimary, btnSecondary, EmptyState, ProgressBar } from "@/components/study-ui";
import { intervalLabel } from "@/lib/study/scheduler";
import type { Grade } from "@/lib/study/types";

/** Tarjeta lista para repasar (viene de GET /api/courses/{id}/reviews/due). */
export type ReviewCard = {
  id: string;
  front: string;
  back: string;
  topic: string | null;
  source: { fileName: string; page: number } | null;
};

const GRADES: { grade: Grade; value: 1 | 2 | 3 | 4; key: string; label: string }[] = [
  { grade: "again", value: 1, key: "1", label: "Otra vez" },
  { grade: "hard", value: 2, key: "2", label: "Difícil" },
  { grade: "good", value: 3, key: "3", label: "Bien" },
  { grade: "easy", value: 4, key: "4", label: "Fácil" },
];

export function ReviewSession({ cards, total }: { cards: ReviewCard[]; total: number }) {
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const [log, setLog] = useState<{ grade: Grade; days: number }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const showRef = useRef<HTMLButtonElement>(null);
  const done = index >= cards.length;

  // Atajos de teclado: espacio muestra la respuesta, 1-4 califica.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (done || saving || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!shown && e.key === " " && document.activeElement?.tagName !== "BUTTON") {
        e.preventDefault();
        setShown(true);
      }
      const g = GRADES.find((x) => x.key === e.key);
      if (shown && g) void grade(g);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Tras calificar, el foco vuelve al botón "Mostrar respuesta" de la siguiente tarjeta.
  useEffect(() => {
    if (!shown) showRef.current?.focus();
  }, [index, shown]);

  async function grade(g: (typeof GRADES)[number]) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/study-items/${cards[index].id}/reviews`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ grade: g.value }),
      });
      if (res.status === 401) throw new Error("Tu sesión caducó. Inicia sesión de nuevo.");
      if (!res.ok) throw new Error("No se pudo guardar tu respuesta. Inténtalo otra vez.");
      const r = (await res.json()) as { interval_days: number };
      setLog((l) => [...l, { grade: g.grade, days: r.interval_days }]);
      setLast(`Próximo repaso ${intervalLabel(r.interval_days)}.`);
      setShown(false);
      setIndex((i) => i + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar tu respuesta.");
    } finally {
      setSaving(false);
    }
  }

  if (done) {
    const again = log.filter((l) => l.grade === "again").length;
    return (
      <div role="status">
        <EmptyState title="Terminaste el repaso de hoy">
          Repasaste {cards.length} tarjetas; {again === 0 ? "ninguna" : again} para repetir pronto.{total > cards.length ? ` Te quedan ${total - cards.length} por repasar: recarga para continuar.` : " Vuelve mañana."}
        </EmptyState>
      </div>
    );
  }

  const card = cards[index];
  return (
    <div className="flex flex-col gap-4">
      <ProgressBar value={index} max={cards.length} label="Progreso del repaso" />
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Tarjeta {index + 1} de {cards.length} · {card.topic ?? "Sin tema"}</p>
      <article aria-label={`Tarjeta ${index + 1}`} className="flex min-h-48 flex-col gap-4 rounded-lg border border-zinc-300 p-6 dark:border-zinc-700">
        <p className="text-lg"><MathText text={card.front} /></p>
        <div aria-live="polite">
          {shown && (
            <div className="flex flex-col gap-2 border-t border-zinc-300 pt-4 dark:border-zinc-700">
              <p className="sr-only">Respuesta</p>
              <p className="text-lg font-medium"><MathText text={card.back} /></p>
              {card.source && (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Fuente: <span className="font-medium">{card.source.fileName}</span>, página {card.source.page}
                </p>
              )}
            </div>
          )}
        </div>
      </article>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {last && !error && <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">{last}</p>}
      {!shown ? (
        <button ref={showRef} type="button" className={btnPrimary} onClick={() => setShown(true)}>
          Mostrar respuesta <span className="text-sm opacity-80">(espacio)</span>
        </button>
      ) : (
        <div role="group" aria-label="¿Qué tan bien la recordaste?" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {GRADES.map((g) => (
            <button key={g.grade} type="button" className={btnSecondary} disabled={saving} onClick={() => void grade(g)}>
              {g.label} <span className="text-sm text-zinc-600 dark:text-zinc-400">({g.key})</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
