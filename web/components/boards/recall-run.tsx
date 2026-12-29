"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { btnPrimary, btnSecondary, field, muted } from "@/components/styles";
import { SessionBar } from "@/components/techniques/session";
import { checkGap, type GapVerdict } from "@/lib/study/gap-answer";

/** answer null: no hay respuesta escrita (un recuadro sin nombre) y la persona se califica al destapar. */
export type RecallStep = { id: string; answer: string | null };
export type RecallResult = { id: string; score: number };
export type FigureState = { current: string; open: ReadonlySet<string>; scores: ReadonlyMap<string, number> };

/**
 * Preguntar uno por uno lo que está tapado en una figura (lámina o mapa). Lo fallado vuelve una vez al
 * final, como práctica: no cambia el resultado.
 */
export function RecallRun({ courseId, steps, known, what, question, clues, figure, onEnd, onExit }: {
  courseId: string;
  steps: RecallStep[];
  known: ReadonlySet<string>;
  what: string;
  question: string;
  /** Pistas escritas de lo que se pregunta, según lo que ya está a la vista. */
  clues?: (id: string, open: ReadonlySet<string>) => string[];
  /** open: lo que ya se puede ver. scores: cómo salió lo respondido. */
  figure: (s: FigureState) => ReactNode;
  onEnd: (results: RecallResult[]) => void;
  onExit: () => void;
}) {
  const [queue, setQueue] = useState(() => steps.map((s) => ({ ...s, again: false })));
  const [at, setAt] = useState(0);
  const [results, setResults] = useState<RecallResult[]>([]);
  const [value, setValue] = useState("");
  const [hint, setHint] = useState(false);
  const [verdict, setVerdict] = useState<GapVerdict | null>(null);
  const [shown, setShown] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const step = queue[at];
  const revealed = shown || verdict !== null;

  useEffect(() => {
    // En el celular el teclado taparía la figura: ahí se abre al tocar el campo.
    if (revealed) nextBtn.current?.focus({ preventScroll: true });
    else if (window.matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
    // «Destapar» no abre el teclado: se enfoca también en el celular.
    if (!revealed && !input.current) nextBtn.current?.focus({ preventScroll: true });
  }, [at, revealed]);

  const waiting = new Set(queue.slice(revealed ? at + 1 : at).map((s) => s.id));
  if (revealed) waiting.delete(step.id);
  const open = new Set(steps.map((s) => s.id).filter((id) => !waiting.has(id)));

  const hints = revealed ? [] : (clues?.(step.id, open) ?? []);

  function next(score: number) {
    const all = step.again ? results : [...results, { id: step.id, score }];
    const steps = !step.again && score === 0 ? [...queue, { ...step, again: true }] : queue;
    if (at + 1 >= steps.length) return onEnd(all);
    setResults(all);
    setQueue(steps);
    setAt(at + 1);
    setValue("");
    setHint(false);
    setVerdict(null);
    setShown(false);
  }
  function check(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return input.current?.focus();
    setVerdict(checkGap(value, step.answer ?? "", known));
  }
  const right = hint ? 0.5 : 1;
  const last = at + 1 === queue.length;

  return (
    <section aria-label={what} className="flex flex-col gap-4">
      <SessionBar at={at + 1} total={queue.length} what={what} courseId={courseId} onExit={onExit} />
      {step.again && <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Segunda vuelta, no cuenta para el resultado</p>}
      {figure({ current: step.id, open, scores: new Map(results.map((r) => [r.id, r.score])) })}
      <form onSubmit={check} className="sticky bottom-(--barra) z-10 -mx-4 flex flex-col gap-3 border-t border-zinc-300 bg-background px-4 py-3 sm:mx-0 sm:px-0 dark:border-zinc-700">
        {hints.length > 0 && (
          <ul className="flex max-h-24 flex-col gap-0.5 overflow-y-auto font-serif">{hints.map((c, i) => <li key={i}>{c}</li>)}</ul>
        )}
        <div role="status" className="flex flex-col gap-1 empty:hidden">
          {verdict && <p className="text-lg font-bold">{verdict.ok ? "¡Correcto!" : value.trim() ? "No coincide." : step.again ? "Queda para la próxima." : "Volverá al final."}</p>}
          {verdict && step.answer && (!verdict.ok || verdict.spelling) && <p>{verdict.ok ? "Se escribe" : "Era"} <strong className="font-serif">{step.answer}</strong>.{!verdict.ok && value.trim() && <> Escribiste «<span className="font-serif">{value.trim()}</span>».</>}</p>}
          {shown && <p className="font-semibold">¿Lo sabías?</p>}
        </div>
        {!revealed && step.answer !== null && (
          <>
            <label className="flex flex-col gap-1.5 font-semibold">
              {question}
              <input ref={input} value={value} onChange={(e) => setValue(e.target.value)} className={`${field} font-serif font-normal`} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
            </label>
            {hint && <p aria-live="polite" className="text-sm">Empieza con <strong className="font-serif">{step.answer[0]}</strong>{step.answer.includes(" ") && ` y son ${step.answer.split(/\s+/).length} palabras`}. Con pista cuenta la mitad.</p>}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <button type="submit" className={`${btnPrimary} ${hint ? "" : "max-sm:col-span-2"}`}>Comprobar</button>
              {!hint && <button type="button" className={btnSecondary} onClick={() => { setHint(true); input.current?.focus(); }}>Primera letra</button>}
              <button type="button" className={btnSecondary} onClick={() => { setValue(""); setVerdict({ ok: false, spelling: false }); }}>No lo sé</button>
            </div>
          </>
        )}
        {!revealed && step.answer === null && (
          <>
            <p className="font-semibold">{question} <span className={`font-normal ${muted}`}>Dilo para ti antes de destapar.</span></p>
            <button type="submit" ref={nextBtn} className={`${btnPrimary} self-start`} onClick={(e) => { e.preventDefault(); setShown(true); }}>Destapar</button>
          </>
        )}
        {shown && (
          <div className="flex flex-wrap gap-2">
            <button ref={nextBtn} type="button" className={btnPrimary} onClick={() => next(1)}>Sí, lo sabía</button>
            <button type="button" className={btnSecondary} onClick={() => next(0)}>No lo sabía</button>
          </div>
        )}
        {verdict && (
          <div className="flex flex-wrap gap-2">
            <button ref={nextBtn} type="button" className={btnPrimary} onClick={() => next(verdict.ok ? right : 0)}>{last && (verdict.ok || step.again) ? "Ver resultado" : "Siguiente"}</button>
            {/* La comparación es de palabras: un sinónimo también vale. */}
            {!verdict.ok && value.trim() && <button type="button" className={btnSecondary} onClick={() => next(right)}>Dije lo mismo, cuéntala</button>}
          </div>
        )}
      </form>
    </section>
  );
}
