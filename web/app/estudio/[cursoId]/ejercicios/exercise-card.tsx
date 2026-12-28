"use client";

import { useState } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { MathText } from "@/components/math-text";
import { btnSecondary, card, linkBtn, muted } from "@/components/study-ui";
import type { ApiItem } from "@/lib/generation/client";

/**
 * Un ejercicio para intentar antes de mirar: los de opción múltiple se corrigen al elegir; los demás
 * dan la solución paso a paso, de uno en uno, como pista. La cita sale con la respuesta, no antes.
 */
export function ExerciseCard({ item, number, onHide }: { item: ApiItem; number: number; onHide: () => void }) {
  const [choice, setChoice] = useState<string | null>(null);
  const [steps, setSteps] = useState(0);
  const [solved, setSolved] = useState(false);
  const mcq = item.type === "mcq" && item.options.length > 0;
  const total = item.solution_steps.length;
  const open = solved || choice !== null;
  const visibleSteps = open ? total : steps;

  return (
    <li className={`${card} flex flex-col gap-4 p-5 sm:p-7`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-lg font-bold">Ejercicio {number}</h3>
        <button type="button" className={`${linkBtn} py-1 text-sm`} onClick={onHide}>
          Ocultar<span className="sr-only"> el ejercicio {number}</span>
        </button>
      </div>
      <p className="font-serif text-lg leading-relaxed whitespace-pre-line"><MathText text={item.front} /></p>

      {mcq && (
        <div role="group" aria-label={`Opciones del ejercicio ${number}`} className="flex flex-col gap-2">
          {item.options.map((o) => {
            const right = o === item.back;
            const tone = !open
              ? "border-zinc-300 hover:border-zinc-500 hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
              : right
                ? "border-blue-600 bg-blue-100 dark:border-blue-400 dark:bg-blue-900"
                : o === choice
                  ? "border-rose-600 bg-rose-100 dark:border-rose-400 dark:bg-rose-950"
                  : "border-zinc-200 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300";
            return (
              <button key={o} type="button" disabled={open} onClick={() => setChoice(o)} className={`min-h-12 rounded-[0.625rem] border px-4 py-3 text-left font-serif text-[1.05rem] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${tone}`}>
                <MathText text={o} />
                {open && right && <span className="ml-2 font-sans text-sm font-bold">Correcta</span>}
                {open && !right && o === choice && <span className="ml-2 font-sans text-sm font-bold">Tu respuesta</span>}
              </button>
            );
          })}
        </div>
      )}

      <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
        {choice !== null && <p className="text-lg font-bold">{choice === item.back ? "¡Correcto!" : "No era esa. Revisa por qué antes de seguir."}</p>}
        {visibleSteps > 0 && (
          <ol className="flex list-decimal flex-col gap-1.5 pl-6 font-serif text-[1.05rem]">
            {item.solution_steps.slice(0, visibleSteps).map((s, i) => <li key={i}><MathText text={s} /></li>)}
          </ol>
        )}
        {open && !mcq && item.back && <p className="font-serif text-lg font-semibold">Respuesta: <MathText text={item.back} /></p>}
        {open && <SourceNote source={item.source} />}
      </div>

      {!open && (
        <div className="flex flex-wrap items-center gap-3">
          {steps < total && (
            <button type="button" className={btnSecondary} onClick={() => setSteps((n) => n + 1)}>
              {steps === 0 ? "Dame una pista" : `Siguiente paso (${steps} de ${total})`}
            </button>
          )}
          <button type="button" className={btnSecondary} onClick={() => setSolved(true)}>Ver solución</button>
          {steps === 0 && <p className={`text-sm ${muted}`}>Inténtalo primero: así se aprende más.</p>}
        </div>
      )}
    </li>
  );
}
