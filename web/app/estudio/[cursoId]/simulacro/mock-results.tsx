"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { SourceNote } from "@/components/generation/source-note";
import { NightPanel } from "@/components/night-panel";
import { MathLine } from "@/components/practice/math-field";
import { ItemTags, ReviewedOptions, SelfGrade, SolutionSteps } from "@/components/practice/review";
import { RichText } from "@/components/practice/rich-text";
import { btnPrimary, btnSecondary, card, linkBtn, ProgressBar, warning } from "@/components/study-ui";
import { postJson, type ApiCorrection, type SelfScore } from "@/lib/generation/client";
import { tutorHref } from "@/lib/tutor/client";
import { autoScore, byTopic, questionScore, totals } from "./results";

const num = (n: number) => n.toLocaleString("es-PE", { maximumFractionDigits: 1 });

/** Relleno = acierto; contorno = por repasar. La forma basta sin distinguir colores. */
const MARKS = {
  right: { cls: "border-boreal bg-boreal text-zinc-950", text: "correcta" },
  half: { cls: "border-resaltador text-resaltador", text: "a medias" },
  wrong: { cls: "border-[#ff8fb8] border-dashed text-[#ffc2d8]", text: "por repasar" },
  pending: { cls: "border-white/40 text-white", text: "sin autoevaluar" },
};
const markOf = (s: number | null) => MARKS[s === null ? "pending" : s >= 1 ? "right" : s > 0 ? "half" : "wrong"];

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
  const weakest = topics.length > 1 ? topics[0] : null;
  const isMissed = (q: (typeof questions)[number]) => (questionScore(q) ?? 1) < 1;
  const missed = questions.filter(isMissed).length;

  async function grade(itemId: string, self: SelfScore): Promise<boolean> {
    setSaving(itemId);
    try {
      await postJson(`/api/attempts/${correction.id}`, { item_id: itemId, self }, "PATCH");
      setQuestions((qs) => qs.map((q) => (q.item.id === itemId ? { ...q, self } : q)));
      setError("");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
      return false;
    } finally {
      setSaving("");
    }
  }

  const auto = useMemo(() => new Map(correction.questions.map((q) => [q.item.id, autoScore(q)])), [correction]);
  // Los resultados con número o fórmula se anotan solos; se pueden cambiar. En orden: cada nota relee el intento.
  const noted = useRef(false);
  /** Lo que la persona ya calificó a mano manda sobre la corrección automática. */
  const byHand = useRef(new Set<string>());
  useEffect(() => {
    if (noted.current) return;
    noted.current = true;
    const pending = correction.questions.filter((q) => auto.get(q.item.id) !== null && q.self === null);
    void (async () => {
      for (const q of pending) if (!byHand.current.has(q.item.id) && !(await grade(q.item.id, auto.get(q.item.id)!))) return;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [correction, auto]);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <NightPanel
          id="cielo-nota"
          values={questions.map((q) => questionScore(q) ?? 0)}
          title={
            <h3 ref={headingRef} tabIndex={-1} className="text-[1.75rem] leading-[1.12] font-extrabold focus:outline-none sm:text-4xl">
              {t.pct === null ? "Autoevalúa tus respuestas para ver tu nota" : `${t.pct}%: ${num(t.score)} de ${num(t.max)} puntos`}
            </h3>
          }
        >
          {weakest && weakest.pct < 100 && <p className="max-w-prose text-[#c4dbe2]">Lo que más te conviene repasar: {weakest.name}.</p>}
          <nav aria-label="Ir a una pregunta" className="-mx-1 mt-1 flex flex-wrap gap-1.5 p-1">
            {questions.map((q, i) => {
              const m = markOf(questionScore(q));
              return (
                <a
                  key={q.item.id}
                  href={`#correccion-${i + 1}`}
                  aria-label={`Pregunta ${i + 1}, ${m.text}`}
                  // Si el filtro la tenía oculta, primero se pinta y luego el enlace salta a ella.
                  onClick={() => flushSync(() => setOnlyMissed(false))}
                  className={`flex size-9 items-center justify-center rounded-lg border-2 text-sm font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${m.cls}`}
                >
                  {i + 1}
                </a>
              );
            })}
          </nav>
        </NightPanel>
        {t.pending > 0 && (
          <p>{t.pending === 1 ? "Falta 1 pregunta abierta" : `Faltan ${t.pending} preguntas abiertas`} por autoevaluar: compara la tuya con la respuesta modelo y di cómo te fue.</p>
        )}
        {correction.late && !timedOut && <p role="status" className={warning}>Enviado fuera de tiempo: no cuenta para tu progreso.</p>}
        {timedOut && <p role="status" className={warning}>Se acabó el tiempo. Enviamos lo que alcanzaste a responder.</p>}
      </div>

      {topics.length > 1 && (
        <section aria-labelledby="por-tema" className="flex flex-col gap-3">
          <h4 id="por-tema" className="text-xl font-bold">Por tema</h4>
          <ul className="flex flex-col gap-3">
            {topics.map((x) => (
              <li key={x.name} className="flex flex-col gap-1">
                <div className="flex justify-between gap-3"><span>{x.name}</span><span className="tabular-nums">{num(x.score)} de {x.graded}</span></div>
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
          <Link href={`/estudio/${courseId}/ejercicios?ver=errores`} className={linkBtn}>Ir a tu cuaderno de errores</Link>
        </div>
      )}
      {error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>}

      <ol className="flex flex-col gap-4">
        {questions.map((q, i) =>
          onlyMissed && !isMissed(q) ? null : (
            <li key={q.item.id} id={`correccion-${i + 1}`} className={`${card} scroll-mt-4 flex flex-col gap-4 p-5 sm:p-6`}>
              <div className="font-serif text-lg leading-snug font-semibold"><span>{i + 1}. </span><RichText text={q.item.front} /></div>
              <ItemTags topic={q.topic} difficulty={q.item.difficulty} />
              {q.correct !== null ? (
                <>
                  <p className={`font-bold ${q.correct ? "text-blue-700 dark:text-blue-300" : "text-red-800 dark:text-red-300"}`}>
                    {q.answer ? (q.correct ? "Correcta" : "Incorrecta") : "Sin responder"}
                  </p>
                  <ReviewedOptions item={q.item} chosen={q.answer} />
                </>
              ) : (
                <>
                  {auto.get(q.item.id) === 1 && <p className="font-bold text-blue-700 dark:text-blue-300">Tu resultado coincide</p>}
                  {auto.get(q.item.id) === 0 && <p className="font-bold text-red-800 dark:text-red-300">Tu resultado no coincide</p>}
                  {q.answer?.trim() ? (
                    <div className="max-w-full overflow-x-auto">
                      Tu respuesta: {q.item.type === "exercise" ? q.answer.trim().split("\n").map((l, n) => <div key={n} className="font-serif"><MathLine text={l} /></div>) : <RichText text={q.answer} />}
                    </div>
                  ) : <p>Sin responder</p>}
                  <p className="font-serif font-semibold">Respuesta modelo: <RichText text={q.item.back ?? ""} /></p>
                </>
              )}
              <SolutionSteps steps={q.item.solution_steps} />
              <SourceNote source={q.item.source} courseId={courseId} />
              {/* En otra pestaña, para no perder de vista la corrección. */}
              <a href={tutorHref(courseId, q.item.id, { options: q.item.options, answer: q.answer })} target="_blank" rel="noopener" className={`${linkBtn} self-start py-1 text-sm`}>
                Preguntar al tutor<span className="sr-only"> por la pregunta {i + 1} (se abre en otra pestaña)</span>
              </a>
              {q.correct === null && (
                <SelfGrade value={q.self as SelfScore | null} busy={saving === q.item.id} about={`la pregunta ${i + 1}`} onGrade={(s) => {
                  byHand.current.add(q.item.id);
                  void grade(q.item.id, s);
                }} />
              )}
            </li>
          ),
        )}
      </ol>
      <button type="button" className={`${btnPrimary} self-start`} onClick={onBack}>Volver a los simulacros</button>
    </div>
  );
}
