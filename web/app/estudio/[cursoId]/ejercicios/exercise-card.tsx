"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { AnswerCheck } from "@/components/practice/answer-check";
import { MathLine } from "@/components/practice/math-field";
import { ItemTags, letter, ReviewedOptions, SelfGrade, SolutionSteps } from "@/components/practice/review";
import { RichText } from "@/components/practice/rich-text";
import { btnSecondary, card, field, linkBtn, muted } from "@/components/study-ui";
import { focusOnMount } from "@/components/techniques/session";
import { postJson, type ApiItem, type SelfScore } from "@/lib/generation/client";
import { checkable } from "@/lib/math/answer";
import { CAUSE_LABELS } from "@/lib/study/learner/labels";
import { CAUSES, type Cause, type Confidence } from "@/lib/study/learner/profile";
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

type Answer = { answer: string } | { self: SelfScore };
const CONFIDENCE_LABELS: Record<Confidence, string> = { seguro: "Estoy seguro", duda: "Tengo dudas" };
const MAX_TRIES = 3;
const chip = `${btnSecondary} text-sm aria-pressed:border-blue-600 aria-pressed:bg-blue-100 dark:aria-pressed:border-blue-400 dark:aria-pressed:bg-blue-900`;

/**
 * Un ejercicio para intentar antes de mirar: los de opción múltiple se corrigen al elegir, y los que
 * tienen un número o una fórmula por respuesta, al comprobar el resultado (sin IA). Los demás
 * dan la solución de a un paso, como pista, y al final la persona dice cómo le fue. La cita sale con
 * la respuesta, no antes. Lo fallado va al cuaderno de errores. Qué tan seguro estaba y por qué falló son
 * opcionales: con eso la app aprende cómo falla.
 */
export function ExerciseCard({ item, courseId, number, note, onHide, onAnswered }: Props) {
  const [choice, setChoice] = useState<string | null>(null);
  const [steps, setSteps] = useState(0);
  const [solved, setSolved] = useState(false);
  const [draft, setDraft] = useState("");
  const [work, setWork] = useState("");
  /** El resultado escrito coincidió con la respuesta. */
  const [matched, setMatched] = useState(false);
  const [self, setSelf] = useState<SelfScore | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<Answer | null>(null);
  const [saved, setSaved] = useState<{ id: number; score: number } | null>(null);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [cause, setCause] = useState<Cause | null>(null);
  const [causeError, setCauseError] = useState(false);
  const mcq = item.type === "mcq" && item.options.length > 0;
  const checks = useMemo(() => !mcq && checkable(item.back), [mcq, item.back]);
  const total = item.solution_steps.length;
  const open = solved || choice !== null;

  async function record(body: Answer) {
    setSaving(true);
    setFailed(null);
    try {
      const r = await postJson<{ id: number; score: number }>(`/api/study-items/${item.id}/answers`, { ...body, ...(confidence ? { confidence } : {}) });
      setSaved(r);
      setCause(null);
      if ("self" in body) setSelf(body.self);
      onAnswered?.(r.score);
    } catch {
      setFailed(body);
    } finally {
      setSaving(false);
    }
  }

  async function explain(c: Cause) {
    if (!saved) return;
    const before = cause;
    setCause(c);
    setCauseError(false);
    const res = await fetch(`/api/study-items/${item.id}/answers`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ answer_id: saved.id, cause: c }),
    }).catch(() => null);
    if (!res?.ok) {
      setCause(before);
      setCauseError(true);
    }
  }

  function choose(o: string) {
    setChoice(o);
    void record({ answer: o });
  }

  /** La primera pista solo orienta; con más ayuda, o a la cuarta, queda a medias y vuelve otro día. */
  function right(tries: number) {
    setMatched(true);
    setSolved(true);
    void record({ self: steps > 1 || tries >= MAX_TRIES ? 0.5 : 1 });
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

      {!open && (
        <div role="group" aria-label="¿Qué tan seguro estás? (opcional)" className="flex flex-wrap items-center gap-2">
          <span className={`text-sm ${muted}`}>Antes de responder, si quieres:</span>
          {(["seguro", "duda"] as const).map((c) => (
            <button key={c} type="button" aria-pressed={confidence === c} onClick={() => setConfidence(confidence === c ? null : c)} className={chip}>{CONFIDENCE_LABELS[c]}</button>
          ))}
        </div>
      )}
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
      {checks && !solved && <AnswerCheck expected={item.back ?? ""} about={`el ejercicio ${number}`} value={draft} onChange={setDraft} work={work} onWork={setWork} onRight={right} />}
      {!mcq && !checks && !solved && (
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
        {matched && <p tabIndex={-1} ref={focusOnMount} className="text-lg font-bold focus:outline-none">¡Correcto!</p>}
        {!mcq && solved && draft.trim() && <p className="max-w-full overflow-x-auto">Tu {checks ? "resultado" : "intento"}: <span className="font-serif">{checks ? <MathLine text={draft} /> : <RichText text={draft} />}</span></p>}
        <SolutionSteps steps={item.solution_steps.slice(0, open ? total : steps)} />
        {open && !mcq && item.back && <p className="font-serif text-lg font-semibold">Respuesta: <RichText text={item.back} /></p>}
        {open && <SourceNote source={item.source} courseId={courseId} />}
        {open && (
          <Link href={tutorHref(courseId, item.id, { options: item.options, answer: choice })} className={`${linkBtn} self-start py-1 text-sm`}>
            Preguntar al tutor<span className="sr-only"> por el ejercicio {number}</span>
          </Link>
        )}
        {matched && self !== null && <p className={`text-sm ${muted}`}>{self === 1 ? "Lo anotamos como «Me salió»." : self === 0.5 ? "Lo anotamos «A medias», porque usaste ayuda o varios intentos." : "Lo anotamos como «No me salió»."} Puedes cambiarlo.</p>}
        {solved && !mcq && <SelfGrade value={self} busy={saving} about={`el ejercicio ${number}`} onGrade={(s) => void record({ self: s })} />}
        {saved !== null && saved.score < 1 && (
          <div className="flex flex-col gap-2">
            {confidence === "seguro" && <p>Estabas seguro. Corregir justo esto, ahora que te sorprendió, es lo que más se recuerda.</p>}
            <div role="group" aria-label={`Qué pasó en el ejercicio ${number}`} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">¿Qué pasó?</span>
              {CAUSES.map((c) => (
                <button key={c} type="button" aria-pressed={cause === c} onClick={() => void explain(c)} className={chip}>{CAUSE_LABELS[c]}</button>
              ))}
            </div>
            {causeError && <p role="alert" className="text-red-800 dark:text-red-300">No pudimos guardar el motivo. Tócalo otra vez.</p>}
            <p className={`text-sm ${muted}`}>Está en tu cuaderno de errores para que lo repitas.</p>
          </div>
        )}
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
