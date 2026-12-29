"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { RichText } from "@/components/practice/rich-text";
import { SessionEnd, useTechniqueSession, type ItemResult, type TechniqueProps } from "@/components/techniques/session";
import { btnPrimary, btnSecondary, card, EmptyState, muted } from "@/components/study-ui";
import { planExpress } from "@/lib/study/session-plan";
import { isCard, type TechniqueItem } from "@/lib/study/technique-material";
import { focusOnMount, QuestionStep, UnsavedNote, useAnswers } from "./question-step";

const MINUTES = [5, 10, 20];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const GRADES = [
  { score: 0, key: "1", label: "No" },
  { score: 0.5, key: "2", label: "A medias" },
  { score: 1, key: "3", label: "La sabía" },
];

export function ExpressReview({ courseId, topicId, items }: TechniqueProps) {
  const [minutes, setMinutes] = useState(10);
  const [plan, setPlan] = useState<TechniqueItem[]>([]);
  /** Lo que no sabía, para una segunda vuelta al final. */
  const [again, setAgain] = useState<TechniqueItem[]>([]);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<ItemResult[]>([]);
  const [end, setEnd] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const [over, setOver] = useState(false);
  const { begin, finish, failed, retry } = useTechniqueSession("repaso-expres", courseId, topicId);
  const answers = useAnswers();

  // La hora de fin sale del reloj: no se atrasa con la pestaña en segundo plano.
  useEffect(() => {
    if (end === null || over) return;
    const id = setInterval(() => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000))), 500);
    return () => clearInterval(id);
  }, [end, over]);

  function start() {
    // «Otra ronda» trae lo que aún no salió; cuando se acaba, se vuelve a empezar.
    const unseen = items.filter((i) => !seen.has(i.id));
    const rest = planExpress(unseen, 20).length ? unseen : items;
    const fits = planExpress(rest, minutes);
    // Si solo hay problemas largos, no caben en 5 minutos: se empieza uno igual.
    const chosen = fits.length ? fits : planExpress(rest, 20);
    setPlan(chosen);
    setSeen(new Set([...(rest === items ? [] : seen), ...chosen.map((i) => i.id)]));
    setAgain([]);
    setIndex(0);
    setResults([]);
    setOver(false);
    setLeft(minutes * 60);
    setEnd(Date.now() + minutes * 60_000);
    begin();
  }

  const queue = [...plan, ...again];
  const second = index >= plan.length;

  /** Pasa a la siguiente o termina si ya no hay tiempo. score: nota de una tarjeta, que avanza al calificar. */
  function next(score?: number) {
    const item = queue[index];
    const all = score === undefined || second ? results : [...results, { item_id: item.id, score }];
    setResults(all);
    const mine = all.find((r) => r.item_id === item.id);
    const repeats = !second && mine !== undefined && mine.score < 1 ? 1 : 0;
    if (repeats) setAgain([...again, item]);
    if (left === 0 || index + 1 >= queue.length + repeats) {
      setOver(true);
      finish({ results: all });
    } else {
      setIndex(index + 1);
    }
  }

  if (plan.length === 0 && planExpress(items, 20, () => 0.5).length === 0) {
    return <EmptyState title="No hay nada que repasar aquí">Crea flashcards de este tema, o elige otro.</EmptyState>;
  }
  if (end === null) {
    return (
      <div className="flex flex-col items-start gap-5">
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="mb-2 font-semibold">¿Cuánto tiempo tienes?</legend>
          {MINUTES.map((m) => (
            <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)} className={`${btnSecondary} aria-pressed:border-blue-600 aria-pressed:bg-blue-100 dark:aria-pressed:border-blue-400 dark:aria-pressed:bg-blue-900`}>{m} minutos</button>
          ))}
        </fieldset>
        <button type="button" className={btnPrimary} onClick={start}>Empezar</button>
        <p className={`text-sm ${muted}`}>No cambia el calendario de tus flashcards.</p>
      </div>
    );
  }
  if (over) {
    const score = new Map(results.map((r) => [r.item_id, r.score]));
    const look = plan.filter((i) => (score.get(i.id) ?? 1) < 1);
    const knew = results.filter((r) => r.score === 1).length;
    return (
      <>
        <UnsavedNote answers={answers} />
        <SessionEnd title={results.length ? `Sabías ${knew} de ${results.length}` : "Repaso terminado"} courseId={courseId} failed={failed} onRetry={retry} onAgain={() => { setEnd(null); setPlan([]); }} again="Otra ronda">
          {results.length === 0 ? (
            <p>No respondiste ninguna esta vez.</p>
          ) : look.length === 0 ? (
            <p>No se te escapó nada. Descansa antes del examen: dormir también ayuda a recordar.</p>
          ) : (
            <section aria-labelledby="mirar" className="flex flex-col gap-3">
              <h4 id="mirar" className="text-lg font-bold">Mira esto justo antes del examen</h4>
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-700">
                {look.map((i) => (
                  <li key={i.id} className="flex flex-col gap-1.5 py-4 first:pt-0 last:pb-0">
                    <p className="font-serif"><RichText text={i.front} /></p>
                    <p className="font-serif text-lg font-semibold"><RichText text={i.back ?? ""} /></p>
                    <SourceNote source={i.source} courseId={courseId} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </SessionEnd>
      </>
    );
  }
  const item = queue[index];
  const key = `${index}-${item.id}`;
  return (
    <div className="flex flex-col gap-4">
      <UnsavedNote answers={answers} />
      <div className="flex items-baseline justify-between gap-3">
        <p className={`text-sm font-semibold ${muted}`}>{second ? "Segunda vuelta" : `Pregunta ${index + 1}`}</p>
        <span role="timer" aria-label="Tiempo restante" className="text-2xl font-bold tabular-nums">{clock(left)}</span>
      </div>
      {/* Aviso único al acabarse el tiempo; el reloj en sí no se anuncia cada segundo. */}
      <p role="status" className="font-medium empty:hidden">{left === 0 ? "Se acabó el tiempo. Termina esta y cerramos." : ""}</p>
      {isCard(item) ? (
        <QuickCard key={key} item={item} onGrade={next} />
      ) : (
        <QuestionStep
          key={key}
          item={item}
          courseId={courseId}
          title="De tus errores"
          answers={answers}
          record={!second}
          onScore={(score) => { if (!second) setResults((r) => [...r, { item_id: item.id, score }]); }}
          onNext={() => next()}
          nextLabel="Siguiente"
        />
      )}
      <button type="button" className={`${btnSecondary} self-start text-sm`} onClick={() => { setOver(true); finish({ results }); }}>Terminar ahora</button>
    </div>
  );
}

function QuickCard({ item, onGrade }: { item: TechniqueItem; onGrade: (score: number) => void }) {
  const [shown, setShown] = useState(false);
  /** Atajos solo con el foco dentro de la tarjeta, para no calificar por una tecla suelta. */
  function onKey(e: KeyboardEvent) {
    if (!shown || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const g = GRADES.find((x) => x.key === e.key);
    if (g) onGrade(g.score);
  }
  return (
    <div onKeyDown={onKey} className={`${card} flex min-h-64 flex-col gap-5 p-5 sm:p-7`}>
      <h3 className="font-serif text-xl leading-relaxed font-semibold"><RichText text={item.front} /></h3>
      {shown ? (
        <>
          <p tabIndex={-1} ref={focusOnMount} className="border-t border-franja/50 pt-4 font-serif text-lg leading-relaxed focus:outline-none"><RichText text={item.back ?? ""} /></p>
          <div role="group" aria-label="¿La sabías? Teclas 1 a 3" className="mt-auto grid grid-cols-3 gap-2">
            {GRADES.map((g) => <button key={g.key} type="button" className={`${btnSecondary} px-2`} onClick={() => onGrade(g.score)}>{g.label}</button>)}
          </div>
        </>
      ) : (
        // Con el foco aquí, Enter o espacio muestran la respuesta.
        <button type="button" ref={focusOnMount} className={`${btnPrimary} mt-auto`} onClick={() => setShown(true)}>Ver respuesta</button>
      )}
    </div>
  );
}
