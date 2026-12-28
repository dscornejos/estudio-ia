"use client";

import Link from "next/link";
import { useState } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { ItemTags, letter, ReviewedOptions, SelfGrade, SolutionSteps } from "@/components/practice/review";
import { RichText } from "@/components/practice/rich-text";
import { btnSecondary, card, field, linkBtn, muted } from "@/components/study-ui";
import { postJson, type ApiItem, type SelfScore } from "@/lib/generation/client";
import { tutorHref } from "@/lib/tutor/client";

type Props = {
  item: ApiItem;
  courseId: string;
  number: number;
  /** Nota bajo el título, p. ej. cuántas veces se falló. */
  note?: string;
  onHide: () => void;
  /** Se llama cuando la respuesta quedó registrada. */
  onAnswered?: (score: number) => void;
};

/**
 * Un ejercicio para intentar antes de mirar: los de opción múltiple se corrigen al elegir; los demás
 * dan la solución de a un paso, como pista, y al final la persona dice cómo le fue. La cita sale con
 * la respuesta, no antes. Lo fallado va al cuaderno de errores.
 */
export function ExerciseCard({ item, courseId, number, note, onHide, onAnswered }: Props) {
  const [choice, setChoice] = useState<string | null>(null);
  const [steps, setSteps] = useState(0);
  const [solved, setSolved] = useState(false);
  const [draft, setDraft] = useState("");
  const [self, setSelf] = useState<SelfScore | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<{ answer: string } | { self: SelfScore } | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const mcq = item.type === "mcq" && item.options.length > 0;
  const total = item.solution_steps.length;
  const open = solved || choice !== null;

  async function record(body: { answer: string } | { self: SelfScore }) {
    setSaving(true);
    setFailed(null);
    try {
      const { score } = await postJson<{ score: number }>(`/api/study-items/${item.id}/answers`, body);
      setSaved(score);
      if ("self" in body) setSelf(body.self);
      onAnswered?.(score);
    } catch {
      setFailed(body);
    } finally {
      setSaving(false);
    }
  }

  function choose(o: string) {
    setChoice(o);
    void record({ answer: o });
  }

  return (
    <li className={`${card} flex flex-col gap-4 p-5 sm:p-7`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-lg font-bold">Ejercicio {number}</h3>
        <button type="button" className={`${linkBtn} py-1 text-sm`} onClick={onHide}>
          Ocultar<span className="sr-only"> el ejercicio {number}</span>
        </button>
      </div>
      <ItemTags topic={item.topic} difficulty={item.difficulty} />
      {note && <p className="text-sm font-medium text-amber-800 dark:text-amber-300">{note}</p>}
      <div className="font-serif text-lg leading-relaxed"><RichText text={item.front} /></div>

      {mcq && !open && (
        <div role="group" aria-label={`Opciones del ejercicio ${number}`} className="flex flex-col gap-2">
          {item.options.map((o, i) => (
            <button key={i} type="button" onClick={() => choose(o)} className="flex min-h-12 gap-3 rounded-[0.625rem] border border-zinc-300 px-4 py-3 text-left font-serif text-[1.05rem] transition-colors hover:border-zinc-500 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:border-zinc-600 dark:hover:bg-zinc-800">
              <span className="font-sans font-bold">{letter(i)}</span>
              <span className="min-w-0 flex-1"><RichText text={o} /></span>
            </button>
          ))}
        </div>
      )}
      {!mcq && !solved && (
        <textarea
          aria-label={`Tu respuesta al ejercicio ${number} (no se guarda)`}
          placeholder="Escribe aquí tu intento para compararlo después"
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className={field}
        />
      )}

      <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
        {choice !== null && <p className="text-lg font-bold">{choice === item.back ? "¡Correcto!" : "No era esa. Revisa por qué antes de seguir."}</p>}
        {mcq && open && <ReviewedOptions item={item} chosen={choice} />}
        {!mcq && solved && draft.trim() && <p>Tu intento: <span className="font-serif"><RichText text={draft} /></span></p>}
        <SolutionSteps steps={item.solution_steps.slice(0, open ? total : steps)} />
        {open && !mcq && item.back && <p className="font-serif text-lg font-semibold">Respuesta: <RichText text={item.back} /></p>}
        {open && <SourceNote source={item.source} courseId={courseId} />}
        {open && (
          <Link href={tutorHref(courseId, item.id, { options: item.options, answer: choice })} className={`${linkBtn} self-start py-1 text-sm`}>
            Preguntar al tutor<span className="sr-only"> por el ejercicio {number}</span>
          </Link>
        )}
        {solved && !mcq && <SelfGrade value={self} busy={saving} about={`el ejercicio ${number}`} onGrade={(s) => void record({ self: s })} />}
        {saved !== null && saved < 1 && <p className={`text-sm ${muted}`}>Está en tu cuaderno de errores para que lo repitas.</p>}
        {failed && (
          <p role="alert" className="text-red-800 dark:text-red-300">
            No pudimos guardar tu respuesta.{" "}
            <button type="button" className={linkBtn} onClick={() => void record(failed)}>Reintentar</button>
          </p>
        )}
      </div>

      {!open && (
        <div className="flex flex-wrap items-center gap-3">
          {steps < total && (
            <button type="button" className={btnSecondary} onClick={() => setSteps((n) => n + 1)}>
              {steps === 0 ? "Dame una pista" : `Siguiente paso (${steps} de ${total})`}
            </button>
          )}
          {!mcq && <button type="button" className={btnSecondary} onClick={() => setSolved(true)}>Ver solución</button>}
          {steps === 0 && <p className={`text-sm ${muted}`}>Inténtalo primero: así se aprende más.</p>}
        </div>
      )}
    </li>
  );
}
