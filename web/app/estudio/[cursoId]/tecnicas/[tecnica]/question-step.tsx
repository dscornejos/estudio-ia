"use client";

import Link from "next/link";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { AnswerCheck } from "@/components/practice/answer-check";
import { MathLine } from "@/components/practice/math-field";
import { letter, ReviewedOptions, SelfGrade, SolutionSteps } from "@/components/practice/review";
import { RichText } from "@/components/practice/rich-text";
import { btnPrimary, btnSecondary, card, field, footAction, linkBtn, warning } from "@/components/study-ui";
import { focusOnMount } from "@/components/techniques/session";
import { postJson, type SelfScore } from "@/lib/generation/client";
import { checkable } from "@/lib/math/answer";
import type { TechniqueItem } from "@/lib/study/technique-material";
import { tutorHref } from "@/lib/tutor/client";

export { focusOnMount };

type Answer = { answer: string } | { self: SelfScore };
type Unsaved = { itemId: string; body: Answer };

/** Guarda respuestas en segundo plano. Las que fallan quedan en cola para reintentar, sin cortar la sesión. */
export function useAnswers() {
  const [unsaved, setUnsaved] = useState<Unsaved[]>([]);
  const [busy, setBusy] = useState(false);
  const save = useCallback(async (itemId: string, body: Answer) => {
    try {
      await postJson(`/api/study-items/${itemId}/answers`, body);
    } catch {
      setUnsaved((u) => [...u, { itemId, body }]);
    }
  }, []);
  async function retry() {
    const pending = unsaved;
    setBusy(true);
    setUnsaved([]);
    // En orden: el cuaderno de errores depende de cuál respuesta fue la última.
    for (const u of pending) await save(u.itemId, u.body);
    setBusy(false);
  }
  return { save, unsaved: unsaved.length, busy, retry: () => void retry() };
}

export function UnsavedNote({ answers }: { answers: ReturnType<typeof useAnswers> }) {
  if (answers.unsaved === 0 && !answers.busy) return null;
  return (
    <p role="alert" className={warning}>
      {answers.busy ? "Guardando…" : answers.unsaved === 1 ? "No pudimos guardar 1 respuesta." : `No pudimos guardar ${answers.unsaved} respuestas.`}{" "}
      {!answers.busy && <button type="button" className={`${linkBtn} min-h-11`} onClick={answers.retry}>Reintentar</button>}
    </p>
  );
}

/** Botones de opciones de una pregunta sin responder. */
export function OptionButtons({ options, onChoose, label }: { options: string[]; onChoose: (o: string) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      {options.map((o, i) => (
        <button key={i} type="button" onClick={() => onChoose(o)} className="flex min-h-12 gap-3 rounded-[0.625rem] border border-zinc-300 px-4 py-3 text-left font-serif text-[1.05rem] transition-colors hover:border-zinc-500 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:border-zinc-600 dark:hover:bg-zinc-800">
          <span className="font-sans font-bold">{letter(i)}</span>
          <span className="min-w-0 flex-1"><RichText text={o} /></span>
        </button>
      ))}
    </div>
  );
}

/** Solución, cita y enlace al tutor: lo que se ve después de responder. */
export function Correction({ item, courseId, chosen }: { item: TechniqueItem; courseId: string; chosen: string | null }) {
  return (
    <>
      {item.type === "mcq" && item.options.length > 0 && <ReviewedOptions item={item} chosen={chosen} />}
      <SolutionSteps steps={item.solution_steps} />
      {item.type !== "mcq" && item.back && <p className="font-serif text-lg font-semibold">Respuesta: <RichText text={item.back} /></p>}
      <SourceNote source={item.source} courseId={courseId} />
      {/* Otra pestaña: aquí se perdería la sesión en curso. */}
      <Link href={tutorHref(courseId, item.id, { options: item.options, answer: chosen })} target="_blank" className={`${linkBtn} self-start py-2 text-sm`}>
        Preguntar al tutor<span className="sr-only"> por esta pregunta (se abre en otra pestaña)</span>
      </Link>
    </>
  );
}

/**
 * Una pregunta: intentar, corregir y seguir. Quien la usa le pone key={item.id} para empezar de cero.
 * La opción múltiple y los resultados con número o fórmula se corrigen solos; en las demás la persona dice cómo le fue.
 */
export function QuestionStep({ item, courseId, title, before, after, record = true, answers, onScore, onNext, nextLabel }: {
  item: TechniqueItem;
  courseId: string;
  title: string;
  /** Algo que pensar antes de responder. */
  before?: ReactNode;
  /** Se muestra al corregir, antes de la solución. */
  after?: ReactNode;
  /** false: no se guarda en el registro de práctica (segunda vuelta). */
  record?: boolean;
  answers: ReturnType<typeof useAnswers>;
  onScore: (score: number) => void;
  onNext: () => void;
  nextLabel: string;
}) {
  const [choice, setChoice] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);
  const [draft, setDraft] = useState("");
  const [work, setWork] = useState("");
  const [matched, setMatched] = useState(false);
  const [self, setSelf] = useState<SelfScore | null>(null);
  const mcq = item.type === "mcq" && item.options.length > 0;
  const checks = useMemo(() => !mcq && checkable(item.back), [mcq, item.back]);
  const open = solved || choice !== null;

  function choose(o: string) {
    setChoice(o);
    onScore(o === item.back ? 1 : 0);
    if (record) void answers.save(item.id, { answer: o });
  }
  function grade(s: SelfScore) {
    if (self !== null) return;
    setSelf(s);
    onScore(s);
    if (record) void answers.save(item.id, { self: s });
  }

  function right(tries: number) {
    setMatched(true);
    setSolved(true);
    grade(tries >= 3 ? 0.5 : 1);
  }

  return (
    <div className={`${card} flex flex-col gap-4 p-5 sm:p-7`}>
      <h3 tabIndex={-1} ref={focusOnMount} className="text-lg font-bold focus:outline-none">{title}</h3>
      <div className="font-serif text-lg leading-relaxed"><RichText text={item.front} /></div>
      {!open && before}
      {mcq && !open && <OptionButtons options={item.options} onChoose={choose} label="Opciones" />}
      {!mcq && !open && (
        <>
          {checks ? <AnswerCheck expected={item.back ?? ""} about="esta pregunta" value={draft} onChange={setDraft} work={work} onWork={setWork} onRight={right} /> : <textarea aria-label="Tu respuesta (no se guarda)" placeholder="Escribe aquí tu respuesta para compararla después" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} className={field} />}
          <button type="button" className={`${btnSecondary} self-start`} onClick={() => setSolved(true)}>Ver solución</button>
        </>
      )}
      {open && (
        <div className="flex flex-col gap-4">
          <p tabIndex={-1} ref={focusOnMount} className="text-lg font-bold focus:outline-none">
            {matched ? "¡Correcto!" : mcq ? (choice === item.back ? "¡Correcto!" : "No era esa. Revisa por qué antes de seguir.") : "Compara tu respuesta con la solución."}
          </p>
          {!mcq && draft.trim() && <p className="max-w-full overflow-x-auto">Tu respuesta: <span className="font-serif">{checks ? <MathLine text={draft} /> : <RichText text={draft} />}</span></p>}
          {after}
          <Correction item={item} courseId={courseId} chosen={choice} />
          {!mcq && !matched && <SelfGrade value={self} busy={self !== null} about="esta pregunta" onGrade={grade} />}
          {(mcq || self !== null) && <div className={footAction}><button type="button" className={btnPrimary} onClick={onNext}>{nextLabel}</button></div>}
        </div>
      )}
    </div>
  );
}
