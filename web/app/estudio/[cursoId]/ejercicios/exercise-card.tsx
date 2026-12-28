"use client";

import Link from "next/link";
import { useState } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { ItemTags, letter, ReviewedOptions, SelfGrade, SolutionSteps } from "@/components/practice/review";
import { RichText } from "@/components/practice/rich-text";
import { btnSecondary, card } from "@/components/study-ui";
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
    <li className={`${card} flex flex-col gap-3 p-4`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-semibold">Ejercicio {number}</h3>
        <button type="button" className="py-1 text-sm text-zinc-600 underline underline-offset-2 dark:text-zinc-400" onClick={onHide}>
          Ocultar<span className="sr-only"> el ejercicio {number}</span>
        </button>
      </div>
      <ItemTags topic={item.topic} difficulty={item.difficulty} />
      {note && <p className="text-sm font-medium text-amber-800 dark:text-amber-300">{note}</p>}
      <div><RichText text={item.front} /></div>

      {mcq && !open && (
        <div role="group" aria-label={`Opciones del ejercicio ${number}`} className="flex flex-col gap-2">
          {item.options.map((o, i) => (
            <button key={i} type="button" onClick={() => choose(o)} className="flex gap-3 rounded-lg border border-zinc-300 p-3 text-left transition hover:border-blue-400 dark:border-zinc-700">
              <span className="font-medium">{letter(i)}</span>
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
          className="rounded-md border border-zinc-400 p-3 dark:bg-transparent"
        />
      )}

      <div aria-live="polite" className="flex flex-col gap-3">
        {choice !== null && <p className="font-medium">{choice === item.back ? "¡Correcto!" : "No era esa. Revisa por qué antes de seguir."}</p>}
        {mcq && open && <ReviewedOptions item={item} chosen={choice} />}
        {!mcq && solved && draft.trim() && <p>Tu intento: <RichText text={draft} /></p>}
        <SolutionSteps steps={item.solution_steps.slice(0, open ? total : steps)} />
        {open && !mcq && item.back && <p className="font-medium">Respuesta: <RichText text={item.back} /></p>}
        {open && <SourceNote source={item.source} courseId={courseId} />}
        {open && (
          <Link href={tutorHref(courseId, item.id, { options: item.options, answer: choice })} className="self-start py-1 text-sm underline underline-offset-2">
            Preguntar al tutor<span className="sr-only"> por el ejercicio {number}</span>
          </Link>
        )}
        {solved && !mcq && <SelfGrade value={self} busy={saving} about={`el ejercicio ${number}`} onGrade={(s) => void record({ self: s })} />}
        {saved !== null && saved < 1 && <p className="text-sm text-zinc-600 dark:text-zinc-400">Está en tu cuaderno de errores para que lo repitas.</p>}
        {failed && (
          <p role="alert" className="text-red-800 dark:text-red-300">
            No pudimos guardar tu respuesta.{" "}
            <button type="button" className="underline underline-offset-2" onClick={() => void record(failed)}>Reintentar</button>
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
          {steps === 0 && <p className="text-sm text-zinc-600 dark:text-zinc-400">Inténtalo primero: así se aprende más.</p>}
        </div>
      )}
    </li>
  );
}
