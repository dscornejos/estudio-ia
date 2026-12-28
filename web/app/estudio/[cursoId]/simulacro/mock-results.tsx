"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { ItemTags, ReviewedOptions, SelfGrade, SolutionSteps } from "@/components/practice/review";
import { RichText } from "@/components/practice/rich-text";
import { btnPrimary, btnSecondary, card, ProgressBar } from "@/components/study-ui";
import { postJson, type ApiCorrection, type SelfScore } from "@/lib/generation/client";
import { tutorHref } from "@/lib/tutor/client";
import { byTopic, questionScore, totals } from "./results";

const num = (n: number) => n.toLocaleString("es-PE", { maximumFractionDigits: 1 });

type Props = { correction: ApiCorrection; courseId: string; timedOut: boolean; onBack: () => void };

/** Corrección: nota, aciertos por tema y cada pregunta con su solución y la página de donde sale. */
export function MockResults({ correction, courseId, timedOut, onBack }: Props) {
  const [questions, setQuestions] = useState(correction.questions);
  const [onlyMissed, setOnlyMissed] = useState(false);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  const t = totals(questions);
  const topics = byTopic(questions);
  const isMissed = (q: (typeof questions)[number]) => (questionScore(q) ?? 1) < 1;
  const missed = questions.filter(isMissed).length;

  async function grade(itemId: string, self: SelfScore) {
    setSaving(itemId);
    try {
      await postJson(`/api/attempts/${correction.id}`, { item_id: itemId, self }, "PATCH");
      setQuestions((qs) => qs.map((q) => (q.item.id === itemId ? { ...q, self } : q)));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setSaving("");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h3 ref={headingRef} tabIndex={-1} className="text-lg font-semibold">
          {t.pct === null ? "Autoevalúa tus respuestas para ver tu nota" : `Resultado: ${num(t.score)} de ${num(t.max)} puntos (${t.pct}%)`}
        </h3>
        {t.pending > 0 && (
          <p>{t.pending === 1 ? "Falta 1 pregunta abierta" : `Faltan ${t.pending} preguntas abiertas`} por autoevaluar: compara la tuya con la respuesta modelo y di cómo te fue.</p>
        )}
        {correction.late && !timedOut && <p role="status" className="rounded-md border border-amber-700 p-3">Enviado fuera de tiempo: no cuenta para tu progreso.</p>}
        {timedOut && <p role="status" className="rounded-md border border-amber-700 p-3">Se acabó el tiempo. Enviamos lo que alcanzaste a responder.</p>}
      </div>

      {topics.length > 1 && (
        <section aria-labelledby="por-tema" className="flex flex-col gap-3">
          <h4 id="por-tema" className="font-semibold">Por tema</h4>
          <ul className="flex flex-col gap-3">
            {topics.map((x) => (
              <li key={x.name} className="flex flex-col gap-1">
                <div className="flex justify-between gap-3 text-sm"><span>{x.name}</span><span className="tabular-nums">{num(x.score)} de {x.graded}</span></div>
                <ProgressBar value={x.pct} max={100} label={`Aciertos en ${x.name}`} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {missed > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btnSecondary} aria-pressed={onlyMissed} onClick={() => setOnlyMissed((v) => !v)}>
            {onlyMissed ? "Ver todas" : `Ver solo ${missed === 1 ? "la que fallaste" : `las ${missed} que fallaste`}`}
          </button>
          <Link href={`/estudio/${courseId}/ejercicios?ver=errores`} className="underline underline-offset-2">Ir a tu cuaderno de errores</Link>
        </div>
      )}
      {error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>}

      <ol className="flex flex-col gap-4">
        {questions.map((q, i) =>
          onlyMissed && !isMissed(q) ? null : (
            <li key={q.item.id} className={`${card} flex flex-col gap-3 p-4`}>
              <div><span className="font-semibold">{i + 1}. </span><RichText text={q.item.front} /></div>
              <ItemTags topic={q.topic} difficulty={q.item.difficulty} />
              {q.correct !== null ? (
                <>
                  <p className={`font-medium ${q.correct ? "text-green-800 dark:text-green-300" : "text-red-800 dark:text-red-300"}`}>
                    {q.answer ? (q.correct ? "Correcta" : "Incorrecta") : "Sin responder"}
                  </p>
                  <ReviewedOptions item={q.item} chosen={q.answer} />
                </>
              ) : (
                <>
                  <p>{q.answer?.trim() ? <>Tu respuesta: <RichText text={q.answer} /></> : "Sin responder"}</p>
                  <p className="font-medium">Respuesta modelo: <RichText text={q.item.back ?? ""} /></p>
                </>
              )}
              <SolutionSteps steps={q.item.solution_steps} />
              <SourceNote source={q.item.source} courseId={courseId} />
              {/* En otra pestaña, para no perder de vista la corrección. */}
              <a href={tutorHref(courseId, q.item.id, { options: q.item.options, answer: q.answer })} target="_blank" rel="noopener" className="self-start py-1 text-sm underline underline-offset-2">
                Preguntar al tutor<span className="sr-only"> por la pregunta {i + 1} (se abre en otra pestaña)</span>
              </a>
              {q.correct === null && (
                <SelfGrade value={q.self as SelfScore | null} busy={saving === q.item.id} about={`la pregunta ${i + 1}`} onGrade={(s) => void grade(q.item.id, s)} />
              )}
            </li>
          ),
        )}
      </ol>
      <button type="button" className={`${btnPrimary} self-start`} onClick={onBack}>Volver a los simulacros</button>
    </div>
  );
}
