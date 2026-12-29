"use client";

import Link from "next/link";
import { useState } from "react";
import { SessionEnd, SessionBar, useTechniqueSession, type ItemResult, type TechniqueProps } from "@/components/techniques/session";
import { btnPrimary, btnSecondary, EmptyState, field, muted, ProgressBar } from "@/components/study-ui";
import { planMixed, topicChoices } from "@/lib/study/session-plan";
import type { TechniqueItem } from "@/lib/study/technique-material";
import { techniqueHref } from "@/lib/study/techniques";
import { QuestionStep, UnsavedNote, useAnswers } from "./question-step";

type Step = { item: TechniqueItem; choices: string[] };

export function MixedSession({ courseId, topicId, topics, items }: TechniqueProps) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [index, setIndex] = useState(0);
  /** Lo que ya salió en esta visita queda para el final de la siguiente mezcla. */
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [results, setResults] = useState<ItemResult[]>([]);
  const { begin, finish, failed, retry } = useTechniqueSession("sesion-mixta", courseId, null);
  const answers = useAnswers();

  function start() {
    const plan = planMixed(items.map((i) => (seen.has(i.id) ? { ...i, error_due: false, answered: true } : i)), topics);
    setSeen(new Set([...seen, ...plan.map((i) => i.id)]));
    setSteps(plan.map((item) => ({ item, choices: topicChoices(item, plan) })));
    setIndex(0);
    setResults([]);
    begin();
  }

  const mixable = new Set(items.filter((i) => i.type !== "flashcard" && i.topic_id).map((i) => i.topic_id)).size >= 2;
  if (!mixable) {
    return topicId ? (
      <EmptyState title="Aquí hacen falta varios temas" action={<Link href={techniqueHref(courseId, "sesion-mixta")} className={btnPrimary}>Mezclar todos los temas</Link>}>
        Esta técnica funciona justamente porque alterna temas, así que no se puede hacer con uno solo.
      </EmptyState>
    ) : (
      <EmptyState title="Faltan ejercicios de otro tema" action={<Link href={`/estudio/${courseId}/ejercicios`} className={btnPrimary}>Generar ejercicios</Link>}>
        Necesitas ejercicios de al menos dos temas para poder mezclarlos.
      </EmptyState>
    );
  }
  if (steps.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="max-w-prose">No te diremos de qué tema es cada pregunta hasta que respondas. Es normal que cueste más que practicar un tema seguido.</p>
        <button type="button" className={btnPrimary} onClick={start}>Empezar</button>
      </div>
    );
  }
  if (index >= steps.length) {
    const score = new Map(results.map((r) => [r.item_id, r.score]));
    const byTopic = new Map<string, { sum: number; total: number }>();
    for (const { item } of steps) {
      const t = byTopic.get(item.topic ?? "Sin tema") ?? { sum: 0, total: 0 };
      byTopic.set(item.topic ?? "Sin tema", { sum: t.sum + (score.get(item.id) ?? 0), total: t.total + 1 });
    }
    const sum = results.reduce((n, r) => n + r.score, 0);
    return (
      <>
        <UnsavedNote answers={answers} />
        <SessionEnd title={`Acertaste ${points(sum)} de ${steps.length}`} values={results.map((r) => r.score)} courseId={courseId} failed={failed} onRetry={retry} onAgain={start} again="Otra mezcla">
          <ul className="flex flex-col gap-4">
            {[...byTopic].sort((a, b) => a[1].sum / a[1].total - b[1].sum / b[1].total).map(([name, t]) => (
              <li key={name} className="flex flex-col gap-1.5">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-serif text-lg font-semibold">{name}</span>
                  <span className="shrink-0 tabular-nums">{points(t.sum)} de {t.total}</span>
                </span>
                <ProgressBar value={t.sum} max={t.total} label={`Aciertos en ${name}`} />
              </li>
            ))}
          </ul>
          {sum < steps.length && <p className={muted}>Lo que no salió bien está en «Mis errores» para repetirlo.</p>}
        </SessionEnd>
      </>
    );
  }
  const step = steps[index];
  const last = index + 1 === steps.length;
  return (
    <div className="flex flex-col gap-4">
      <UnsavedNote answers={answers} />
      <SessionBar at={index + 1} total={steps.length} courseId={courseId} />
      <MixedQuestion
        key={step.item.id}
        step={step}
        courseId={courseId}
        answers={answers}
        last={last}
        onScore={(score) => setResults((r) => [...r, { item_id: step.item.id, score }])}
        onNext={() => {
          if (last) finish({ results });
          setIndex(index + 1);
        }}
      />
    </div>
  );
}

const points = (n: number) => String(n).replace(".", ",");

function MixedQuestion({ step, courseId, answers, last, onScore, onNext }: {
  step: Step;
  courseId: string;
  answers: ReturnType<typeof useAnswers>;
  last: boolean;
  onScore: (score: number) => void;
  onNext: () => void;
}) {
  const { item, choices } = step;
  const [guess, setGuess] = useState<string | null>(null);
  const [plan, setPlan] = useState("");
  const problem = item.type === "exercise" && item.solution_steps.length > 0;
  return (
    <QuestionStep
      item={item}
      courseId={courseId}
      title="Responde sin mirar el tema"
      answers={answers}
      onScore={onScore}
      onNext={onNext}
      nextLabel={last ? "Ver resultado" : "Siguiente"}
      before={
        problem ? (
          <label className="flex flex-col gap-2">
            <span className="font-semibold">¿Qué harías primero? <span className={`font-normal ${muted}`}>Opcional</span></span>
            <input value={plan} maxLength={200} autoComplete="off" onChange={(e) => setPlan(e.target.value)} placeholder="Nombra el método o el primer paso" className={field} />
          </label>
        ) : choices.length > 1 ? (
          <div role="group" aria-label="¿De qué tema es? Opcional" className="flex flex-col gap-2">
            <p className="font-semibold">¿De qué tema es? <span className={`font-normal ${muted}`}>Opcional</span></p>
            <div className="flex flex-wrap gap-2">
              {choices.map((c) => (
                <button key={c} type="button" aria-pressed={guess === c} onClick={() => setGuess(guess === c ? null : c)} className={`${btnSecondary} text-sm aria-pressed:border-blue-600 aria-pressed:bg-blue-100 dark:aria-pressed:border-blue-400 dark:aria-pressed:bg-blue-900`}>{c}</button>
              ))}
            </div>
          </div>
        ) : null
      }
      after={
        <div className="flex flex-col gap-1">
          <p>
            Tema: <span className="font-serif font-semibold">{item.topic}</span>.
            {guess && (guess === item.topic ? " Lo reconociste." : ` Pensaste que era ${guess}.`)}
          </p>
          {plan.trim() && <p>Empezarías por: <span className="font-serif">{plan}</span>. Compáralo con el primer paso.</p>}
        </div>
      }
    />
  );
}
