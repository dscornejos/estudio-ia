"use client";

import { useState } from "react";
import { RichText } from "@/components/practice/rich-text";
import { SessionEnd, SessionBar, useTechniqueSession, type TechniqueProps } from "@/components/techniques/session";
import { btnPrimary, btnSecondary, card, EmptyState, field, muted } from "@/components/study-ui";
import { matchesAnswer, orderCases } from "@/lib/study/session-plan";
import { splitCase, type TechniqueItem } from "@/lib/study/technique-material";
import { Correction, focusOnMount, OptionButtons, UnsavedNote, useAnswers } from "./question-step";

const MAX_HYPOTHESES = 3;
const CONFIDENCE = ["baja", "media", "alta"] as const;
type Confidence = (typeof CONFIDENCE)[number];
type Note = { hypotheses: string[]; confidence: Confidence | null };

export function StagedCase({ courseId, items }: TechniqueProps) {
  const [cases, setCases] = useState<TechniqueItem[]>([]);
  const [index, setIndex] = useState(0);
  const { begin, finish, failed, retry } = useTechniqueSession("caso-por-etapas", courseId, null);
  const answers = useAnswers();
  const total = items.filter((i) => splitCase(i)).length;

  if (total === 0) {
    return <EmptyState title="Aún no hay casos para esta técnica">Genera ejercicios de este curso: los casos clínicos aparecerán aquí. También puedes elegir otro tema.</EmptyState>;
  }
  if (cases.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="max-w-prose">En cada parte anota hasta {MAX_HYPOTHESES} hipótesis. Puedes cambiarlas cuando aparezcan datos nuevos: de eso se trata.</p>
        <button type="button" className={btnPrimary} onClick={() => { setCases(orderCases(items)); begin(); }}>Empezar un caso</button>
        <p className={`text-sm ${muted}`}>{total === 1 ? "Tienes 1 caso." : `Tienes ${total} casos.`}</p>
      </div>
    );
  }
  const current = cases[index];
  const more = index + 1 < cases.length;
  return (
    <div className="flex flex-col gap-4">
      <UnsavedNote answers={answers} />
      <OneCase
        key={current.id}
        item={current}
        courseId={courseId}
        failed={failed}
        onRetry={retry}
        onAnswer={(o) => {
          void answers.save(current.id, { answer: o });
          finish({ results: [{ item_id: current.id, score: o === current.back ? 1 : 0 }], topicId: current.topic_id });
        }}
        onAgain={more ? () => { begin(); setIndex(index + 1); } : undefined}
      />
    </div>
  );
}

function OneCase({ item, courseId, failed, onRetry, onAnswer, onAgain }: {
  item: TechniqueItem;
  courseId: string;
  failed: boolean;
  onRetry: () => void;
  onAnswer: (option: string) => void;
  onAgain?: () => void;
}) {
  const { stages, question } = splitCase(item)!;
  const [stage, setStage] = useState(0);
  const [notes, setNotes] = useState<Note[]>([]);
  const [hypotheses, setHypotheses] = useState<string[]>([]);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [text, setText] = useState("");
  const [choice, setChoice] = useState<string | null>(null);
  const asking = stage >= stages.length;

  /** Las anotadas más lo que quedó escrito sin agregar. */
  function withPending(): string[] {
    const t = text.replace(/\s+/g, " ").trim();
    if (!t || hypotheses.length >= MAX_HYPOTHESES || hypotheses.some((h) => h.toLowerCase() === t.toLowerCase())) return hypotheses;
    return [...hypotheses, t];
  }
  function add() {
    setHypotheses(withPending());
    setText("");
  }
  function advance() {
    const all = withPending();
    setNotes([...notes, { hypotheses: all, confidence: all.length ? confidence : null }]);
    setHypotheses(all);
    setText("");
    setConfidence(null);
    setStage(stage + 1);
  }

  const vignette = (
    <div className="flex flex-col gap-3 font-serif text-lg leading-relaxed">
      {stages.slice(0, stage + 1).map((s, i) => {
        const fresh = i === stage;
        return (
          <p key={i} tabIndex={fresh ? -1 : undefined} ref={fresh ? focusOnMount : undefined} className={fresh ? "border-l-[3px] border-franja pl-4 focus:outline-none" : ""}>
            {fresh && i > 0 && <span className="sr-only">Datos nuevos: </span>}
            <RichText text={s} />
          </p>
        );
      })}
    </div>
  );

  if (choice !== null) {
    return (
      <SessionEnd title={choice === item.back ? "¡Correcto!" : "No era esa"} values={choice === item.back ? stages.map(() => 1) : []} courseId={courseId} failed={failed} onRetry={onRetry} onAgain={onAgain} again="Otro caso">
        <details>
          <summary className="py-2 font-medium">Volver a leer el caso</summary>
          <div className="mt-1 font-serif text-lg leading-relaxed"><RichText text={item.front} /></div>
        </details>
        <p className="font-serif text-lg font-semibold"><RichText text={question} /></p>
        <Evolution notes={notes} answer={item.back ?? ""} />
        <Correction item={item} courseId={courseId} chosen={choice} />
        {!onAgain && <p className={muted}>Ya viste todos los casos que hay aquí. Genera más en «Ejercicios».</p>}
      </SessionEnd>
    );
  }

  return (
    <>
    <SessionBar at={Math.min(stage + 1, stages.length)} total={stages.length} what="Parte" courseId={courseId} />
    <div className={`${card} flex flex-col gap-5 p-5 sm:p-7`}>
      {vignette}
      {asking ? (
        <>
          <p tabIndex={-1} ref={focusOnMount} className="font-serif text-lg font-semibold focus:outline-none"><RichText text={question} /></p>
          <Listed hypotheses={hypotheses} />
          <OptionButtons options={item.options} label="Opciones" onChoose={(o) => { setChoice(o); onAnswer(o); }} />
        </>
      ) : (
        <div className="flex flex-col gap-4 border-t border-zinc-200 pt-5 dark:border-zinc-700">
          <h3 className="text-lg font-bold">{stage === 0 ? "Con estos datos, ¿en qué piensas?" : "¿Cambia algo con lo nuevo?"}</h3>
          {hypotheses.length > 0 && (
            <ul aria-label="Tus hipótesis" className="flex flex-wrap gap-2">
              {hypotheses.map((h) => (
                <li key={h} className="flex min-h-11 max-w-full items-center rounded-[0.625rem] border border-zinc-300 pl-3 dark:border-zinc-600">
                  <span className="min-w-0 break-words py-1">{h}</span>
                  <button type="button" onClick={() => setHypotheses(hypotheses.filter((x) => x !== h))} className="flex size-11 shrink-0 items-center justify-center rounded-[0.625rem] text-xl hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-zinc-800">
                    <span aria-hidden="true">×</span><span className="sr-only">Quitar {h}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {hypotheses.length < MAX_HYPOTHESES ? (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
              <input aria-label="Agregar una hipótesis" placeholder={hypotheses.length ? "Otra hipótesis" : "Una hipótesis"} value={text} maxLength={120} autoComplete="off" onChange={(e) => setText(e.target.value)} className={field} />
              <button type="submit" className={btnSecondary} disabled={!text.trim()}>Agregar</button>
            </form>
          ) : (
            <p className={`text-sm ${muted}`}>Llegaste a {MAX_HYPOTHESES}. Quita una para cambiarla.</p>
          )}
          {(hypotheses.length > 0 || text.trim()) && (
            <fieldset className="flex flex-wrap items-center gap-2">
              <legend className="float-left mr-1 font-semibold">¿Cuánta seguridad tienes?</legend>
              {CONFIDENCE.map((c) => (
                <button key={c} type="button" aria-pressed={confidence === c} onClick={() => setConfidence(c)} className={`${btnSecondary} text-sm aria-pressed:border-blue-600 aria-pressed:bg-blue-100 dark:aria-pressed:border-blue-400 dark:aria-pressed:bg-blue-900`}>
                  {c[0].toUpperCase() + c.slice(1)}
                </button>
              ))}
            </fieldset>
          )}
          <button type="button" className={`${btnPrimary} self-start`} onClick={advance}>
            {hypotheses.length === 0 && !text.trim() ? "Seguir sin hipótesis" : stage + 1 < stages.length ? "Ver más datos" : "Ver la pregunta"}
          </button>
        </div>
      )}
    </div>
    </>
  );
}

function Listed({ hypotheses }: { hypotheses: string[] }) {
  return hypotheses.length ? <p className={muted}>Pensabas en: {hypotheses.join(", ")}.</p> : null;
}

/** Cómo cambiaron las hipótesis. Solo señala una coincidencia si es clara. */
function Evolution({ notes, answer }: { notes: Note[]; answer: string }) {
  if (notes.every((n) => n.hypotheses.length === 0)) return null;
  const hit = notes.findIndex((n) => n.hypotheses.some((h) => matchesAnswer(h, answer)));
  return (
    <section aria-label="Cómo cambiaron tus hipótesis" className="flex flex-col gap-2">
      <h4 className="font-bold">Cómo cambiaron tus hipótesis</h4>
      <ol className="flex flex-col gap-1.5">
        {notes.map((n, i) => {
          const prev = i > 0 ? notes[i - 1].hypotheses : n.hypotheses;
          const dropped = prev.filter((h) => !n.hypotheses.includes(h));
          return (
            <li key={i}>
              <span className="font-semibold">Parte {i + 1}:</span>{" "}
              {n.hypotheses.length ? n.hypotheses.join(", ") : "sin hipótesis"}
              {n.confidence && <span className={muted}> (seguridad {n.confidence})</span>}
              {dropped.length > 0 && <span className={muted}>. Descartaste {dropped.join(", ")}</span>}
            </li>
          );
        })}
      </ol>
      {hit >= 0 && <p>{hit === 0 ? "Pensaste en la respuesta desde la primera parte." : `Pensaste en la respuesta a partir de la parte ${hit + 1}.`}</p>}
    </section>
  );
}
