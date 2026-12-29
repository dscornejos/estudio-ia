"use client";

import { MathText } from "@/components/math-text";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { NightPanel } from "@/components/night-panel";
import { btnPrimary, btnSecondary, linkBtn, ProgressBar, warning } from "@/components/study-ui";
import { setHidden } from "@/lib/generation/client";
import { markAnswered } from "@/lib/offline/decks";
import { enqueue, type Stop } from "@/lib/offline/outbox";
import { isVolatile } from "@/lib/offline/store";
import { onSync, sync } from "@/lib/offline/sync";
import { nextReviewNote } from "@/lib/study/scheduler";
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
  { grade: "again", value: 1, key: "1", label: "Otra vez", tone: "bg-rose-100 text-rose-950 hover:bg-rose-200 dark:bg-rose-900/70 dark:text-rose-50 dark:hover:bg-rose-800" },
  { grade: "hard", value: 2, key: "2", label: "Difícil", tone: "bg-amber-100 text-amber-950 hover:bg-amber-200 dark:bg-amber-900/70 dark:text-amber-50 dark:hover:bg-amber-800" },
  { grade: "good", value: 3, key: "3", label: "Bien", tone: "bg-blue-100 text-blue-950 hover:bg-blue-200 dark:bg-blue-900/70 dark:text-blue-50 dark:hover:bg-blue-800" },
  { grade: "easy", value: 4, key: "4", label: "Fácil", tone: "bg-sky-100 text-sky-950 hover:bg-sky-200 dark:bg-sky-900/70 dark:text-sky-50 dark:hover:bg-sky-800" },
];

/** Cuánta luz enciende cada tarjeta en el cierre del repaso. */
const LIGHT: Record<Grade, number> = { again: 0.12, hard: 0.45, good: 0.8, easy: 1 };
const panelTitle = "text-[1.75rem] leading-[1.12] font-extrabold sm:text-4xl";
const panelText = "max-w-prose text-[#c4dbe2]";

/** Por qué hay respuestas esperando en el dispositivo. */
const WAITING: Record<Stop, (n: string) => string> = {
  "sin-red": (n) => `Sin conexión. ${n} en este dispositivo; se enviarán solas cuando vuelva.`,
  servidor: (n) => `${n} en este dispositivo porque el servidor no contesta. Volveremos a intentarlo.`,
  sesion: (n) => `Tu sesión caducó. ${n} en este dispositivo; se enviarán cuando vuelvas a entrar.`,
  "otra-cuenta": (n) => `Entraste con otra cuenta en otra pestaña. ${n} en este dispositivo; se enviarán cuando vuelvas a la tuya.`,
};

/**
 * Repaso fluido: al calificar se pasa a la siguiente tarjeta al instante. La respuesta se guarda primero en
 * el dispositivo y luego se envía (lib/offline): sin internet, o si se cierra la pestaña, no se pierde.
 * Las marcadas "Otra vez" vuelven al final de la sesión como práctica: esa vuelta no se guarda, para
 * no alterar el calendario de repasos.
 * offline: repaso desde la copia del dispositivo; se quita lo que necesita al servidor.
 */
export function ReviewSession({ cards, total, freshLeft = 0, courseId, userId, practiceOnly = false, offline = false, onExit }: { cards: ReviewCard[]; total: number; /** Nuevas que no entraron en esta tanda. */ freshLeft?: number; courseId: string; userId: string; practiceOnly?: boolean; offline?: boolean; onExit?: () => void }) {
  const router = useRouter();
  const [retryCards, setRetryCards] = useState<ReviewCard[]>([]);
  const queue = [...cards, ...retryCards];
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const [log, setLog] = useState<{ grade: Grade; days: number | null }[]>([]);
  const [lights, setLights] = useState<number[]>([]);
  const [inFlight, setInFlight] = useState(0);
  const [waiting, setWaiting] = useState<{ left: number; stop: Stop } | null>(null);
  /** Puesto en el resumen de cada respuesta enviada, por tarjeta. */
  const slots = useRef(new Map<string, number>());
  const [last, setLast] = useState<string | null>(null);
  const [hidden, setHiddenCard] = useState<{ id: string; note: string; undo: boolean } | null>(null);
  const showRef = useRef<HTMLButtonElement>(null);
  const [drag, setDrag] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const done = index >= queue.length;
  const current = queue[index];
  const practice = practiceOnly || index >= cards.length;

  // Lo envíe esta pantalla o el agente de fondo, aquí llega el resultado.
  useEffect(
    () =>
      onSync((r, who) => {
        if (who !== userId) return;
        setWaiting(r.stop && r.left > 0 ? { left: r.left, stop: r.stop } : null);
        const mine = r.saved.filter((x) => slots.current.has(x.cardId) && x.interval_days !== undefined);
        if (mine.length === 0) return;
        const days = new Map(mine.map((x) => [slots.current.get(x.cardId)!, x.interval_days!]));
        const newest = mine[mine.length - 1];
        setLast(nextReviewNote(newest.interval_days!, newest.reason));
        setLog((l) => l.map((x, i) => (days.has(i) ? { ...x, days: days.get(i)! } : x)));
      }),
    [userId],
  );

  const send = useCallback(
    async (cardId: string, g: (typeof GRADES)[number]) => {
      setInFlight((n) => n + 1);
      try {
        await enqueue({ userId, courseId, cardId, grade: g.value });
        await markAnswered(courseId, cardId, g.grade).catch(() => {});
        await sync(userId);
      } catch {
        setWaiting((w) => ({ left: (w?.left ?? 0) + 1, stop: "servidor" }));
      } finally {
        setInFlight((n) => n - 1);
      }
    },
    [userId, courseId],
  );

  const reveal = useCallback(() => setShown(true), []);
  const grade = useCallback(
    (g: (typeof GRADES)[number]) => {
      if (done) return;
      if (g.grade === "again") setRetryCards((r) => [...r, current]);
      if (index < cards.length) setLights((l) => [...l, LIGHT[g.grade]]);
      if (practice) {
        setShown(false);
        setIndex((i) => i + 1);
        return;
      }
      slots.current.set(current.id, log.length);
      setLog((l) => [...l, { grade: g.grade, days: null }]);
      setShown(false);
      setIndex((i) => i + 1);
      void send(current.id, g);
    },
    [current, done, practice, index, cards.length, log.length, send],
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

  const alerts = (
    <>
      {hidden && (
        <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">
          {hidden.note}{" "}
          {hidden.undo && <button type="button" className={`${linkBtn} py-1`} onClick={() => void undoHide(hidden.id)}>Deshacer</button>}
        </p>
      )}
      {waiting && (
        <div role="status" className={`flex flex-wrap items-center gap-3 ${warning}`}>
          <p className="min-w-0 flex-1 basis-60">{WAITING[waiting.stop](waiting.left === 1 ? "Guardamos 1 respuesta" : `Guardamos ${waiting.left} respuestas`)}{isVolatile() && " No cierres esta página hasta entonces: el navegador no nos deja guardarlas de forma permanente."}</p>
          {waiting.stop === "sesion" ? (
            <a href="/entrar" className={btnSecondary}>Entrar</a>
          ) : waiting.stop !== "otra-cuenta" && (
            <button type="button" className={btnSecondary} disabled={inFlight > 0} onClick={() => void sync(userId).catch(() => {})}>Enviar ahora</button>
          )}
        </div>
      )}
    </>
  );

  if (done && practiceOnly) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <NightPanel id="cielo-practica" values={lights} title={<h3 className={panelTitle}>¡Práctica terminada!</h3>}>
          <p className={panelText}>Tu calendario de repasos sigue igual.</p>
        </NightPanel>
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
        <NightPanel id="cielo-repaso" values={lights} title={<h3 className={panelTitle}>¡Repaso de hoy terminado!</h3>}>
          <p className={panelText}>
          Repasaste {log.length} {log.length === 1 ? "tarjeta" : "tarjetas"}: {good} {good === 1 ? "recordada" : "recordadas"} y {again === 0 ? "ninguna" : again} para repetir pronto.
          {total - cards.length > freshLeft
            ? ` Te quedan ${total - cards.length - freshLeft} por repasar; puedes seguir o dejarlas para luego.`
            : freshLeft > 0
              ? ` ${freshLeft === 1 ? "Queda 1 nueva" : `Quedan ${freshLeft} nuevas`} para los próximos días; si quieres, adelanta ahora.`
              : " Vuelve mañana."}
          {inFlight > 0 && !waiting && " Guardando tus últimas respuestas…"}
          </p>
        </NightPanel>
        <div className="flex flex-wrap gap-3">
          {!offline && total > cards.length && (
            <button type="button" className={btnPrimary} disabled={inFlight > 0 || !!waiting} onClick={() => router.refresh()}>Seguir con más</button>
          )}
          {offline ? (
            <button type="button" className={btnPrimary} onClick={onExit}>Volver a mis cursos</button>
          ) : (
            <Link href={`/estudio/${courseId}/progreso`} className={btnSecondary}>Ver qué sigue</Link>
          )}
        </div>
        {alerts}
      </div>
    );
  }

  const swipe = swipeResult(drag, 0);
  return (
    <div className="isolate flex flex-col gap-4 sm:gap-5">
      <div className="flex items-center gap-3">
        <div className="flex-1"><ProgressBar value={index} max={queue.length} label="Progreso del repaso" /></div>
        <p className="text-sm tabular-nums text-zinc-600 dark:text-zinc-400">{index + 1}/{queue.length}</p>
      </div>
      <article
        key={`${current.id}-${index}`}
        aria-label={`Tarjeta ${index + 1}`}
        onClick={() => !shown && reveal()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        style={drag ? { translate: `${drag / 2}px 0`, rotate: `${drag / 60}deg` } : undefined}
        className={`relative flex min-h-[min(20rem,42svh)] touch-pan-y flex-col rounded-md border border-zinc-200 bg-surface shadow-[0_10px_28px_rgb(10_31_45/0.1)] dark:border-zinc-600 ${queue.length - index > 1 ? "before:absolute before:inset-x-2 before:-bottom-2 before:-z-10 before:h-8 before:rounded-md before:border before:border-zinc-300 before:bg-zinc-50 dark:before:border-zinc-600 dark:before:bg-zinc-900" : ""} ${shown ? "" : "cursor-pointer"} ${swipe === "good" ? "bg-blue-100! dark:bg-blue-900!" : swipe === "again" ? "bg-rose-100! dark:bg-rose-950!" : ""}`}
      >
        <p className="border-b-2 border-franja px-5 py-3 text-[0.95rem] font-semibold sm:px-8">{index < cards.length && practiceOnly ? "Práctica extra (no cambia tu calendario)" : practice ? "Otra vuelta a las que fallaste (no cambia tu calendario)" : (current.topic ?? "Sin tema")}</p>
        <div className="flex flex-1 flex-col justify-center gap-6 px-5 py-7 font-serif sm:px-8">
          <p className="whitespace-pre-line break-words text-xl leading-normal sm:text-2xl sm:leading-snug"><MathText text={current.front} /></p>
          <div aria-live="polite" className="empty:hidden">
            {shown && (
              <div className="animate-fade-up flex flex-col gap-4 border-t border-zinc-300 pt-6 dark:border-zinc-600">
                <p className="sr-only">Respuesta</p>
                <p className="whitespace-pre-line break-words text-xl leading-normal font-semibold"><MathText text={current.back} /></p>
                {current.source && (
                  <p className="font-sans text-sm">
                    Fuente: <mark>{current.source.fileName}, página {current.source.page}</mark>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </article>
      {alerts}
      {last && !waiting && <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">{last}</p>}
      <div className="sticky bottom-(--barra) z-10 -mx-2 -my-2 bg-background p-2 lg:static">
      {!shown ? (
        <button ref={showRef} type="button" className={`${btnPrimary} min-h-14 w-full text-lg`} onClick={reveal}>
          Mostrar respuesta <span className="hidden text-sm font-medium opacity-80 pointer-fine:inline">(espacio)</span>
        </button>
      ) : (
        <div role="group" aria-label="¿Qué tan bien la recordaste?" className="grid grid-cols-4 gap-2 sm:gap-3">
          {GRADES.map((g) => (
            <button key={g.grade} type="button" className={`min-h-14 rounded-[0.625rem] px-1 text-[0.95rem] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 active:translate-y-px sm:text-base ${g.tone}`} onClick={() => grade(g)}>
              {g.label} <span className="hidden text-sm font-medium opacity-75 pointer-fine:inline">({g.key})</span>
            </button>
          ))}
        </div>
      )}
      {shown && !offline && (
        <div className="flex flex-wrap gap-x-6 text-sm">
          <Link href={tutorHref(courseId, current.id)} className={`${linkBtn} py-1`}>No la entiendo, preguntar al tutor</Link>
          <button type="button" className={`${linkBtn} py-1`} onClick={() => void hideCurrent()}>
            No me sirve, ocultar esta tarjeta
          </button>
        </div>
      )}
      </div>
      {index === 0 && (
        <p className="hidden text-sm text-zinc-600 pointer-coarse:block dark:text-zinc-400">
          {shown ? "Desliza a la derecha si la sabías o a la izquierda para repetirla." : "Toca la tarjeta para ver la respuesta."}
        </p>
      )}
      <details className="hidden text-sm text-zinc-600 pointer-fine:block dark:text-zinc-400">
        <summary className="w-fit py-1 underline underline-offset-4">Atajos de teclado</summary>
        <p className="mt-1">Espacio o Enter: mostrar respuesta. 1 a 4: calificar. Flecha izquierda: volver a ocultarla.</p>
      </details>
    </div>
  );
}
