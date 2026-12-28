"use client";

import Link from "next/link";
import { useState } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { MathText } from "@/components/math-text";
import { btnSecondary, card } from "@/components/study-ui";
import type { ApiItem } from "@/lib/generation/client";
import { tutorHref } from "@/lib/tutor/client";

/**
 * Un ejercicio para intentar antes de mirar: los de opción múltiple se corrigen al elegir; los demás
 * dan la solución paso a paso, de uno en uno, como pista. La cita sale con la respuesta, no antes.
 */
export function ExerciseCard({ courseId, item, number, onHide }: { courseId: string; item: ApiItem; number: number; onHide: () => void }) {
  const [choice, setChoice] = useState<string | null>(null);
  const [steps, setSteps] = useState(0);
  const [solved, setSolved] = useState(false);
  const mcq = item.type === "mcq" && item.options.length > 0;
  const total = item.solution_steps.length;
  const open = solved || choice !== null;
  const visibleSteps = open ? total : steps;

  return (
    <li className={`${card} flex flex-col gap-3 p-4`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-semibold">Ejercicio {number}</h3>
        <button type="button" className="py-1 text-sm text-zinc-600 underline underline-offset-2 dark:text-zinc-400" onClick={onHide}>
          Ocultar<span className="sr-only"> el ejercicio {number}</span>
        </button>
      </div>
      <p className="whitespace-pre-line"><MathText text={item.front} /></p>

      {mcq && (
        <div role="group" aria-label={`Opciones del ejercicio ${number}`} className="flex flex-col gap-2">
          {item.options.map((o) => {
            const right = o === item.back;
            const tone = !open
              ? "border-zinc-300 hover:border-blue-400 dark:border-zinc-700"
              : right
                ? "border-teal-600 bg-teal-50 dark:bg-teal-950/40"
                : o === choice
                  ? "border-rose-500 bg-rose-50 dark:bg-rose-950/40"
                  : "border-zinc-300 opacity-70 dark:border-zinc-700";
            return (
              <button key={o} type="button" disabled={open} onClick={() => setChoice(o)} className={`rounded-lg border p-3 text-left transition ${tone}`}>
                <MathText text={o} />
                {open && right && <span className="ml-2 text-sm font-medium">✓ Correcta</span>}
                {open && !right && o === choice && <span className="ml-2 text-sm font-medium">✗ Tu respuesta</span>}
              </button>
            );
          })}
        </div>
      )}

      <div aria-live="polite" className="flex flex-col gap-2">
        {choice !== null && <p className="font-medium">{choice === item.back ? "¡Correcto!" : "No era esa. Revisa por qué antes de seguir."}</p>}
        {visibleSteps > 0 && (
          <ol className="list-decimal pl-6">
            {item.solution_steps.slice(0, visibleSteps).map((s, i) => <li key={i}><MathText text={s} /></li>)}
          </ol>
        )}
        {open && !mcq && item.back && <p className="font-medium">Respuesta: <MathText text={item.back} /></p>}
        {open && <SourceNote source={item.source} />}
        {open && (
          <Link href={tutorHref(courseId, item.id, { options: item.options, answer: choice })} className="self-start py-1 text-sm underline underline-offset-2">
            Preguntar al tutor<span className="sr-only"> por el ejercicio {number}</span>
          </Link>
        )}
      </div>

      {!open && (
        <div className="flex flex-wrap items-center gap-3">
          {steps < total && (
            <button type="button" className={btnSecondary} onClick={() => setSteps((n) => n + 1)}>
              {steps === 0 ? "Dame una pista" : `Siguiente paso (${steps} de ${total})`}
            </button>
          )}
          <button type="button" className={btnSecondary} onClick={() => setSolved(true)}>Ver solución</button>
          {steps === 0 && <p className="text-sm text-zinc-600 dark:text-zinc-400">Inténtalo primero: así se aprende más.</p>}
        </div>
      )}
    </li>
  );
}
