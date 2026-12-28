"use client";

import { MathText } from "@/components/math-text";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { btnPrimary, btnSecondary, card as cardBox, EmptyState, ProgressBar } from "@/components/study-ui";
import { setHidden } from "@/lib/generation/client";
import { intervalLabel } from "@/lib/study/scheduler";
import { swipeResult } from "@/lib/study/swipe";
import type { Grade } from "@/lib/study/types";
import { tutorHref } from "@/lib/tutor/client";

/** Tarjeta lista para repasar (viene de GET /api/courses/{id}/reviews/due). */
export type ReviewCard = {
  id: string;
  front: string;
  back: string;
  topic: string | null;
  source: { fileName: string; page: number } | null;
};

const GRADES: { grade: Grade; value: 1 | 2 | 3 | 4; key: string; label: string; tone: string }[] = [
  { grade: "again", value: 1, key: "1", label: "Otra vez", tone: "hover:border-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40" },
  { grade: "hard", value: 2, key: "2", label: "Difícil", tone: "hover:border-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40" },
  { grade: "good", value: 3, key: "3", label: "Bien", tone: "hover:border-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40" },
  { grade: "easy", value: 4, key: "4", label: "Fácil", tone: "hover:border-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/40" },
];

type Pending = { cardId: string; value: 1 | 2 | 3 | 4; grade: Grade };

/**
 * Repaso fluido: al calificar se pasa a la siguiente tarjeta al instante y el guardado ocurre en
 * segundo plano. Si algún guardado falla se avisa y se puede reintentar, sin perder la sesión.
 * Las marcadas "Otra vez" vuelven al final de la sesión como práctica: esa vuelta no se guarda, para
 * no alterar el calendario de repasos.
 */
export function ReviewSession({ cards, total, courseId, practiceOnly = false }: { cards: ReviewCard[]; total: number; courseId: string; practiceOnly?: boolean }) {
  const router = useRouter();
  const [retryCards, setRetryCards] = useState<ReviewCard[]>([]);
  const queue = [...cards, ...retryCards];
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const [log, setLog] = useState<{ grade: Grade; days: number | null }[]>([]);
  const [inFlight, setInFlight] = useState(0);
  const [failed, setFailed] = useState<Pending[]>([]);
  const [authLost, setAuthLost] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  const [hidden, setHiddenCard] = useState<{ id: string; note: string; undo: boolean } | null>(null);
  const showRef = useRef<HTMLButtonElement>(null);
  const [drag, setDrag] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const done = index >= queue.length;
  const current = queue[index];
  const practice = practiceOnly || index >= cards.length;

  const send = useCallback(async (p: Pending, slot: number | null) => {
    setInFlight((n) => n + 1);
    try {
      const res = await fetch(`/api/study-items/${p.cardId}/reviews`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ grade: p.value }),
      });
      if (res.status === 401) {
        setAuthLost(true);
        throw new Error("auth");
      }
      if (!res.ok) throw new Error("save");
      const r = (await res.json()) as { interval_days: number };
      setLast(`Próximo repaso ${intervalLabel(r.interval_days)}.`);
      if (slot !== null) setLog((l) => l.map((x, i) => (i === slot ? { ...x, days: r.interval_days } : x)));
      setFailed((f) => f.filter((x) => x.cardId !== p.cardId));
    } catch {
      setFailed((f) => (f.some((x) => x.cardId === p.cardId) ? f : [...f, p]));
    } finally {
      setInFlight((n) => n - 1);
    }
  }, []);

  const reveal = useCallback(() => setShown(true), []);
  const grade = useCallback(
    (g: (typeof GRADES)[number]) => {
      if (done) return;
      if (g.grade === "again") setRetryCards((r) => [...r, current]);
      if (practice) {
        setShown(false);
        setIndex((i) => i + 1);
        return;
      }
      const slot = log.length;
      setLog((l) => [...l, { grade: g.grade, days: null }]);
      setShown(false);
      setIndex((i) => i + 1);
      void send({ cardId: current.id, value: g.value, grade: g.grade }, slot);
    },
    [current, done, practice, log.length, send],
  );

  // Atajos: espacio o Enter muestran la respuesta; 1-4 califican; Retroceso/← vuelve a ocultarla.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (done || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (!shown && (e.key === " " || e.key === "Enter") && tag !== "button") {
        e.preventDefault();
        reveal();
        return;
      }
      if (shown && e.key === "ArrowLeft") {
        setShown(false);
        return;
      }
      const g = GRADES.find((x) => x.key === e.key);
      if (shown && g) {
        e.preventDefault();
        grade(g);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done, shown, reveal, grade]);

  // En pantallas táctiles, con la respuesta a la vista: deslizar a la derecha es "Bien" y a la izquierda "Otra vez".
  function onPointerDown(e: React.PointerEvent) {
    if (shown && e.pointerType !== "mouse" && e.isPrimary) start.current = { x: e.clientX, y: e.clientY };
  }
  function onPointerMove(e: React.PointerEvent) {
    if (start.current) setDrag(e.clientX - start.current.x);
  }
  function onPointerEnd(e: React.PointerEvent) {
    const from = start.current;
    start.current = null;
    setDrag(0);
    if (!from || e.type === "pointercancel") return;
    const result = swipeResult(e.clientX - from.x, e.clientY - from.y);
    const g = GRADES.find((x) => x.grade === result);
    if (g) grade(g);
  }

  // Tras calificar, el foco vuelve al botón "Mostrar respuesta" de la siguiente tarjeta.
  useEffect(() => {
    if (!shown) showRef.current?.focus({ preventScroll: true });
  }, [index, shown]);

  async function hideCurrent() {
    const id = current.id;
    try {
      await setHidden(id, true);
      setHiddenCard({ id, note: "Tarjeta oculta: no volverá a salir.", undo: true });
      setLast(null);
      setShown(false);
      setIndex((i) => i + 1);
    } catch {
      setHiddenCard({ id, note: "No se pudo ocultar la tarjeta. Inténtalo de nuevo.", undo: false });
    }
  }
  async function undoHide(id: string) {
    try {
      await setHidden(id, false);
      setHiddenCard({ id, note: "Recuperada: saldrá en tu próximo repaso.", undo: false });
    } catch {
      setHiddenCard({ id, note: "No se pudo recuperar la tarjeta. Inténtalo de nuevo.", undo: true });
    }
  }

  const retry = () => {
    const pending = failed;
    setFailed([]);
    setAuthLost(false);
    pending.forEach((p) => void send(p, null));
  };

  const alerts = (
    <>
      {hidden && (
        <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">
          {hidden.note}{" "}
          {hidden.undo && <button type="button" className="py-1 underline underline-offset-2" onClick={() => void undoHide(hidden.id)}>Deshacer</button>}
        </p>
      )}
      {authLost && <p role="alert" className="text-sm text-red-700 dark:text-red-400">Tu sesión caducó. Inicia sesión de nuevo; tus últimas respuestas no se guardaron.</p>}
      {failed.length > 0 && !authLost && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-300 p-3 text-sm text-red-800 dark:border-red-800 dark:text-red-300">
          No se pudieron guardar {failed.length} {failed.length === 1 ? "respuesta" : "respuestas"}.
          <button type="button" className={btnSecondary} onClick={retry}>Reintentar</button>
        </div>
      )}
    </>
  );

  if (done && practiceOnly) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <EmptyState title="¡Práctica terminada! 🌅">Tu calendario de repasos sigue igual.</EmptyState>
        {alerts}
        <Link href={`/estudio/${courseId}/progreso`} className={`${btnSecondary} self-start`}>Ver qué sigue</Link>
      </div>
    );
  }

  if (done) {
    const again = log.filter((l) => l.grade === "again").length;
    const good = log.length - again;
    return (
      <div role="status" className="flex flex-col gap-4">
        <EmptyState title="¡Repaso de hoy terminado! 🌅">
          Repasaste {log.length} {log.length === 1 ? "tarjeta" : "tarjetas"}: {good} {good === 1 ? "recordada" : "recordadas"} y {again === 0 ? "ninguna" : again} para repetir pronto.
          {total > cards.length ? ` Te quedan ${total - cards.length} por repasar; puedes seguir o dejarlas para luego.` : " Vuelve mañana."}
          {inFlight > 0 && " Guardando tus últimas respuestas…"}
        </EmptyState>
        <div className="flex flex-wrap gap-3">
          {total > cards.length && (
            <button type="button" className={btnPrimary} disabled={inFlight > 0 || failed.length > 0} onClick={() => router.refresh()}>Seguir con más</button>
          )}
          <Link href={`/estudio/${courseId}/progreso`} className={btnSecondary}>Ver qué sigue</Link>
        </div>
        {alerts}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <div className="flex-1"><ProgressBar value={index} max={queue.length} label="Progreso del repaso" /></div>
        <p className="text-sm tabular-nums text-zinc-600 dark:text-zinc-400">{index + 1}/{queue.length}</p>
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{index < cards.length && practiceOnly ? "Práctica extra (no cambia tu calendario)" : practice ? "Otra vuelta a las que fallaste (no cambia tu calendario)" : (current.topic ?? "Sin tema")}</p>
      <article
        key={`${current.id}-${index}`}
        aria-label={`Tarjeta ${index + 1}`}
        onClick={() => !shown && reveal()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        style={drag ? { translate: `${drag / 2}px 0`, rotate: `${drag / 60}deg` } : undefined}
        className={`${cardBox} animate-fade-up flex min-h-56 touch-pan-y flex-col justify-center gap-4 p-6 sm:p-8 ${shown ? "" : "cursor-pointer"} ${swipeResult(drag, 0) === "good" ? "border-teal-500! bg-teal-50! dark:bg-teal-950/40!" : swipeResult(drag, 0) === "again" ? "border-rose-500! bg-rose-50! dark:bg-rose-950/40!" : ""}`}
      >
        <p className="text-xl leading-relaxed"><MathText text={current.front} /></p>
        <div aria-live="polite">
          {shown && (
            <div className="animate-fade-up flex flex-col gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-700">
              <p className="sr-only">Respuesta</p>
              <p className="text-xl font-medium leading-relaxed"><MathText text={current.back} /></p>
              {current.source && (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Fuente: <span className="font-medium">{current.source.fileName}</span>, página {current.source.page}
                </p>
              )}
            </div>
          )}
        </div>
      </article>
      {alerts}
      {last && failed.length === 0 && <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">{last}</p>}
      {!shown ? (
        <button ref={showRef} type="button" className={`${btnPrimary} py-3`} onClick={reveal}>
          Mostrar respuesta <span className="hidden text-sm opacity-80 pointer-fine:inline">(espacio)</span>
        </button>
      ) : (
        <div role="group" aria-label="¿Qué tan bien la recordaste?" className="animate-fade-up grid grid-cols-2 gap-2 sm:grid-cols-4">
          {GRADES.map((g) => (
            <button key={g.grade} type="button" className={`${btnSecondary} py-3 ${g.tone}`} onClick={() => grade(g)}>
              {g.label} <span className="hidden text-sm text-zinc-600 pointer-fine:inline dark:text-zinc-400">({g.key})</span>
            </button>
          ))}
        </div>
      )}
      {shown && (
        <div className="flex flex-wrap gap-x-5 text-sm text-zinc-600 dark:text-zinc-400">
          <Link href={tutorHref(courseId, current.id)} className="py-1 underline underline-offset-2">No la entiendo, preguntar al tutor</Link>
          <button type="button" className="py-1 underline underline-offset-2" onClick={() => void hideCurrent()}>
            No me sirve, ocultar esta tarjeta
          </button>
        </div>
      )}
      <p className="hidden text-sm text-zinc-600 pointer-coarse:block dark:text-zinc-400">
        Toca la tarjeta para ver la respuesta. Luego desliza a la derecha si la sabías o a la izquierda para repetirla.
      </p>
      <details className="hidden text-sm text-zinc-600 pointer-fine:block dark:text-zinc-400">
        <summary className="cursor-pointer py-1 underline underline-offset-2">Atajos de teclado</summary>
        <p className="mt-1">Espacio o Enter: mostrar respuesta. 1 a 4: calificar. Flecha izquierda: volver a ocultarla.</p>
      </details>
    </div>
  );
}
