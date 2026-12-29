"use client";

import { useState } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { looksMath, MathField, MathLine } from "@/components/practice/math-field";
import { RichText } from "@/components/practice/rich-text";
import { SessionEnd, SessionBar, useTechniqueSession, type TechniqueProps } from "@/components/techniques/session";
import { btnPrimary, btnSecondary, card, EmptyState, field, footAction, muted } from "@/components/study-ui";
import { exampleRounds, hiddenSteps, nextLevel, planExamples, stepsScore } from "@/lib/study/session-plan";
import type { TechniqueItem } from "@/lib/study/technique-material";
import { focusOnMount, QuestionStep, UnsavedNote, useAnswers } from "./question-step";

/** Resultado de una vuelta. hidden = 0: solo se estudió. */
type Round = { item: TechniqueItem; hidden: number; score: number | null };

export function FadedExamples({ courseId, topicId, topics, items }: TechniqueProps) {
  const [examples, setExamples] = useState<TechniqueItem[]>([]);
  const [used, setUsed] = useState<ReadonlySet<string>>(new Set());
  const [rounds, setRounds] = useState<Round[]>([]);
  const [level, setLevel] = useState(0);
  /** Último paso de la vuelta anterior: dos fallos seguidos pueden caer entre dos problemas. */
  const [lastMark, setLastMark] = useState<boolean | null>(null);
  const { begin, finish, failed, retry } = useTechniqueSession("ejemplos-guiados", courseId, topicId);
  const answers = useAnswers();
  const total = exampleRounds(examples);

  function start() {
    const next = planExamples(items, topics, used);
    setExamples(next);
    setUsed(new Set([...used, ...next.map((i) => i.id)]));
    setRounds([]);
    setLevel(0);
    setLastMark(null);
    begin();
  }

  function done(marks: boolean[], score: number | null) {
    const item = examples[rounds.length % examples.length];
    const all = [...rounds, { item, hidden: hiddenSteps(item.solution_steps.length, level, total), score }];
    setRounds(all);
    setLevel(nextLevel(level, lastMark === null ? marks : [lastMark, ...marks]));
    setLastMark(marks.length ? marks[marks.length - 1] : null);
    if (all.length < total) return;
    // Si un problema salió en varias vueltas, cuenta la última.
    const last = new Map(all.filter((r) => r.score !== null).map((r) => [r.item.id, r.score!]));
    finish({ results: [...last].map(([item_id, s]) => ({ item_id, score: s })), items: all.length, topicId: item.topic_id });
  }

  if (!items.some((i) => i.type !== "flashcard" && i.solution_steps.length >= 2)) {
    return <EmptyState title="Faltan problemas con solución por pasos">Genera ejercicios de este tema, o elige otro que ya los tenga.</EmptyState>;
  }
  if (examples.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="max-w-prose">Elegimos problemas parecidos entre sí. Si un paso se te resiste, el siguiente no se pone más difícil.</p>
        <button type="button" className={btnPrimary} onClick={start}>Empezar</button>
      </div>
    );
  }
  if (rounds.length >= total) {
    const alone = rounds.filter((r) => r.hidden === r.item.solution_steps.length);
    return (
      <>
        <UnsavedNote answers={answers} />
        <SessionEnd
          title={alone.some((r) => r.score === 1) ? "Ya lo resuelves por tu cuenta" : "Terminaste la serie"}
          values={rounds.map((r) => r.score ?? 1)}
          courseId={courseId}
          failed={failed}
          onRetry={retry}
          onAgain={start}
          again="Otra serie"
        >
          <ol className="flex flex-col gap-3">
            {rounds.map((r, i) => (
              <li key={i} className="flex flex-col gap-0.5">
                <span className="line-clamp-2 font-serif"><RichText text={r.item.front} /></span>
                <span className={muted}>{roundSummary(r)}</span>
              </li>
            ))}
          </ol>
          {alone.length === 0 && <p>Todavía con ayuda, y está bien: repite la serie otro día para quitar más pasos.</p>}
        </SessionEnd>
      </>
    );
  }

  const item = examples[rounds.length % examples.length];
  const hidden = hiddenSteps(item.solution_steps.length, level, total);
  const n = rounds.length + 1;
  const nextLabel = n < total ? "Siguiente problema" : "Ver resultado";
  const full = hidden === item.solution_steps.length;
  return (
    <div className="flex flex-col gap-4">
      <UnsavedNote answers={answers} />
      <SessionBar at={n} total={total} what="Problema" courseId={courseId} />
      {full && item.type === "mcq" && item.options.length > 0 ? (
        <FullChoice key={n} item={item} courseId={courseId} answers={answers} nextLabel={nextLabel} onDone={(s) => done([s === 1], s)} />
      ) : (
        <Example
          key={n}
          item={item}
          courseId={courseId}
          hidden={hidden}
          again={rounds.some((r) => r.item.id === item.id)}
          nextLabel={nextLabel}
          onDone={(marks) => {
            const score = marks.length ? stepsScore(marks) : null;
            // Con ayuda y todo bien no cuenta como resuelto: solo queda en la sesión. La opción múltiple
            // se registra únicamente al elegir una opción.
            if (score !== null && item.type !== "mcq" && (full || score < 1)) void answers.save(item.id, { self: score });
            done(marks, score);
          }}
        />
      )}
    </div>
  );
}

function roundSummary(r: Round): string {
  const total = r.item.solution_steps.length;
  if (r.hidden === 0) return "Estudiaste la solución completa.";
  const how = r.hidden >= total ? "Sin ayuda" : `${r.hidden === 1 ? "Con 1 paso borrado" : `Con ${r.hidden} pasos borrados`}`;
  return `${how}: ${r.score === 1 ? "te salió" : r.score === 0 ? "no te salió" : "te salió a medias"}.`;
}

/** Sin ningún paso a la vista, una pregunta de opción múltiple se responde eligiendo. */
function FullChoice({ item, courseId, answers, nextLabel, onDone }: {
  item: TechniqueItem;
  courseId: string;
  answers: ReturnType<typeof useAnswers>;
  nextLabel: string;
  onDone: (score: number) => void;
}) {
  const [score, setScore] = useState(0);
  return <QuestionStep item={item} courseId={courseId} title="Ahora, sin ningún paso" answers={answers} onScore={setScore} onNext={() => onDone(score)} nextLabel={nextLabel} />;
}

function Example({ item, courseId, hidden, again, nextLabel, onDone }: {
  item: TechniqueItem;
  courseId: string;
  hidden: number;
  again: boolean;
  nextLabel: string;
  onDone: (marks: boolean[]) => void;
}) {
  const steps = item.solution_steps;
  const shown = steps.length - hidden;
  const [marks, setMarks] = useState<boolean[]>([]);
  const [drafts, setDrafts] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [why, setWhy] = useState("");
  const complete = marks.length === hidden;
  const math = looksMath(item.front);
  const active = shown + marks.length;
  // El paso del medio suele ser donde se decide el método.
  const asked = Math.floor(steps.length / 2);

  function mark(ok: boolean) {
    setMarks([...marks, ok]);
    setDrafts([...drafts, draft]);
    setDraft("");
    setRevealed(false);
  }

  const title = hidden === 0 ? "Estudia la solución completa" : shown === 0 ? "Ahora, sin ningún paso" : hidden === 1 ? "Falta el último paso" : `Faltan los últimos ${hidden} pasos`;
  return (
    <div className={`${card} flex flex-col gap-5 p-5 sm:p-7`}>
      <div className="flex flex-col gap-1">
        <h3 tabIndex={-1} ref={focusOnMount} className="text-lg font-bold focus:outline-none">{title}</h3>
        {again && <p className={muted}>Es un problema que ya viste, ahora con menos ayuda.</p>}
      </div>
      <div className="font-serif text-lg leading-relaxed"><RichText text={item.front} /></div>
      <ol className="flex flex-col gap-4">
        {steps.map((s, i) => {
          const m = i - shown;
          const label = <span className="font-sans text-base font-bold">Paso {i + 1}</span>;
          if (i < shown) return <li key={i} className="flex flex-col gap-0.5 font-serif text-[1.05rem]">{label}<RichText text={s} /></li>;
          if (m < marks.length) {
            return (
              <li key={i} className="flex flex-col gap-0.5 font-serif text-[1.05rem]">
                {label}
                <RichText text={s} />
                {drafts[m].trim() && <span className={`text-base ${muted}`}>Tu intento: {math ? <MathLine text={drafts[m]} /> : <RichText text={drafts[m]} />}</span>}
                <span className={`font-sans text-sm font-semibold ${marks[m] ? "text-blue-700 dark:text-blue-300" : "text-amber-800 dark:text-amber-300"}`}>{marks[m] ? "Te salió" : "No te salió"}</span>
              </li>
            );
          }
          if (i > active) return <li key={i} className={`flex flex-col ${muted}`}>{label}<span>Por resolver</span></li>;
          return (
            <li key={i} className="flex flex-col gap-3 border-l-[3px] border-franja pl-4">
              {label}
              {revealed ? (
                <>
                  {draft.trim() && <p>Tu intento: <span className="font-serif">{math ? <MathLine text={draft} /> : <RichText text={draft} />}</span></p>}
                  <p tabIndex={-1} ref={focusOnMount} className="font-serif text-[1.05rem] focus:outline-none"><RichText text={s} /></p>
                  <div role="group" aria-label={`Cómo te fue en el paso ${i + 1}`} className="flex flex-wrap gap-2">
                    <button type="button" className={btnSecondary} onClick={() => mark(true)}>Me salió</button>
                    <button type="button" className={btnSecondary} onClick={() => mark(false)}>No me salió</button>
                  </div>
                </>
              ) : (
                <>
                  {/* En el segundo paso borrado y siguientes el foco pasa al campo; en el primero, al título. */}
                  {math ? (
                    <MathField label={`Tu paso ${i + 1} (no se guarda)`} hideLabel focus={marks.length > 0} placeholder="¿Qué harías en este paso?" value={draft} onChange={setDraft} onEnter={() => draft.trim() && setRevealed(true)} />
                  ) : (
                    <textarea ref={marks.length > 0 ? focusOnMount : undefined} aria-label={`Tu paso ${i + 1} (no se guarda)`} placeholder="¿Qué harías en este paso?" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} className={field} />
                  )}
                  <button type="button" className={`${btnPrimary} self-start`} onClick={() => setRevealed(true)}>Ver el paso</button>
                </>
              )}
            </li>
          );
        })}
      </ol>
      {complete && (
        <div className="flex flex-col gap-4">
          {item.back && <p tabIndex={-1} ref={hidden > 0 ? focusOnMount : undefined} className="font-serif text-lg font-semibold focus:outline-none">Respuesta: <RichText text={item.back} /></p>}
          <SourceNote source={item.source} courseId={courseId} />
          {hidden === 0 && (
            <label className="flex flex-col gap-2">
              <span className="font-semibold">¿Por qué se hace el paso {asked + 1}? Explícalo con tus palabras.</span>
              <textarea rows={2} value={why} onChange={(e) => setWhy(e.target.value)} className={field} />
              <span className={`text-sm ${muted}`}>Es para ti y no se guarda. Si no puedes explicarlo, vuelve a leer el paso.</span>
            </label>
          )}
          <div className={footAction}><button type="button" className={btnPrimary} onClick={() => onDone(marks)}>{nextLabel}</button></div>
        </div>
      )}
    </div>
  );
}
