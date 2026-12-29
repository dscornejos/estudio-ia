"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { SourceNote } from "@/components/generation/source-note";
import { RichText } from "@/components/practice/rich-text";
import { btnPrimary, btnSecondary, card, muted } from "@/components/study-ui";
import type { ApiSource } from "@/lib/generation/client";
import type { SheetBody } from "@/lib/study/core/sheet";
import { shuffle } from "@/lib/study/technique-material";
import { orderScore, startOrder } from "./sheet-order";

type Events = SheetBody["timeline"];

/** Línea de tiempo en orden. `placed`: en qué lugar puso la persona cada suceso (desde 0), para corregir. */
export function Timeline({ events, sources, courseId, placed }: { events: Events; sources: ApiSource[]; courseId: string; placed?: number[] }) {
  return (
    <ol className="ml-2 flex flex-col gap-6 border-l-2 border-franja/60 pl-6">
      {events.map((e, i) => (
        <li key={i} className="relative flex flex-col gap-1.5">
          <span aria-hidden="true" className="absolute top-1.5 -left-[1.95rem] size-3 rounded-full bg-franja" />
          <span className="font-bold"><RichText text={e.when} /></span>
          <span className="font-serif text-[1.05rem]"><RichText text={e.what} /></span>
          {placed && (
            <span className={`text-sm font-semibold ${placed[i] === i ? "text-blue-700 dark:text-blue-300" : "text-amber-800 dark:text-amber-300"}`}>
              {placed[i] === i ? "Lo pusiste en su lugar" : `Va en el lugar ${i + 1}; lo pusiste en el ${placed[i] + 1}`}
            </span>
          )}
          <SourceNote source={sources[e.cite] ?? null} courseId={courseId} />
        </li>
      ))}
    </ol>
  );
}

const moveBtn = `${btnSecondary} px-3 text-sm aria-disabled:cursor-not-allowed aria-disabled:opacity-50`;

/** Ordenar los sucesos con botones; la fecha solo se ve al comprobar, porque daría la respuesta. */
export function OrderTimeline({ events, sources, courseId, onDone }: { events: Events; sources: ApiSource[]; courseId: string; onDone: (score: number) => void }) {
  const [order, setOrder] = useState(() => startOrder(shuffle(events.map((_, i) => i))));
  const [checked, setChecked] = useState(false);
  const [said, setSaid] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const score = orderScore(order, events.map((e) => e.when));

  function move(at: number, by: -1 | 1) {
    const to = at + by;
    if (to < 0 || to >= order.length) return;
    const next = [...order];
    [next[at], next[to]] = [next[to], next[at]];
    const id = order[at];
    flushSync(() => {
      setOrder(next);
      setSaid(`Ahora en el lugar ${to + 1} de ${order.length}`);
    });
    // Al reordenar, el navegador puede perder el foco: sigue en el mismo botón del mismo suceso.
    listRef.current?.querySelector<HTMLButtonElement>(`[data-move="${id}:${by}"]`)?.focus();
  }

  if (checked) {
    const placed = events.map((_, i) => order.indexOf(i));
    return (
      <div className="flex flex-col gap-5">
        <p role="status" className="text-lg font-bold">
          {score === 1 ? "Orden correcto." : score >= 0.7 ? "Casi: revisa los que cambiaste de lugar." : "Todavía no. Fíjate en qué lleva a qué."}
        </p>
        <Timeline events={events} sources={sources} courseId={courseId} placed={score === 1 ? undefined : placed} />
        <button type="button" className={`${btnPrimary} self-start`} onClick={() => onDone(score)}>Continuar</button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p>Ordena de lo primero a lo último.</p>
      <ol ref={listRef} className="flex flex-col gap-2">
        {order.map((id, at) => (
          <li key={id} className={`${card} flex flex-wrap items-center gap-3 p-3 sm:px-4`}>
            <span className={`w-6 text-center font-bold tabular-nums ${muted}`}>{at + 1}</span>
            <span className="min-w-0 flex-1 basis-56 font-serif"><RichText text={events[id].what} /></span>
            <span className="flex gap-2">
              <button type="button" data-move={`${id}:-1`} aria-disabled={at === 0} className={moveBtn} onClick={() => move(at, -1)}>Subir<span className="sr-only">: {events[id].what}</span></button>
              <button type="button" data-move={`${id}:1`} aria-disabled={at === order.length - 1} className={moveBtn} onClick={() => move(at, 1)}>Bajar<span className="sr-only">: {events[id].what}</span></button>
            </span>
          </li>
        ))}
      </ol>
      <p role="status" className="sr-only">{said}</p>
      <button type="button" className={`${btnPrimary} self-start`} onClick={() => setChecked(true)}>Comprobar</button>
    </div>
  );
}
