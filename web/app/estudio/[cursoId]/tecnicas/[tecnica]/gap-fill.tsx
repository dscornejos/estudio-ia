"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { RichText } from "@/components/practice/rich-text";
import { btnPrimary, btnSecondary, card, EmptyState, footAction, muted } from "@/components/study-ui";
import { SessionBar, SessionEnd, useTechniqueSession, type ItemResult, type TechniqueProps } from "@/components/techniques/session";
import { checkGap, vocabulary, type GapVerdict } from "@/lib/study/gap-answer";
import { makeGap, shuffle, type Gap, type TechniqueItem } from "@/lib/study/technique-material";

const PER_SESSION = 10;
type Sentence = { item: TechniqueItem; gap: Gap };
type Step = Sentence & { again: boolean };

const quoteOf = (s: Sentence) => s.gap.before + s.gap.answer + s.gap.after;

/** Una por frase del material, primero las que toca repasar, y barajadas. */
function pick(all: Sentence[]): Step[] {
  const seen = new Set<string>();
  const unique = shuffle(all).filter((s) => !seen.has(quoteOf(s)) && seen.add(quoteOf(s)));
  const due = unique.sort((a, b) => Number(b.item.schedule?.due ?? false) - Number(a.item.schedule?.due ?? false));
  return shuffle(due.slice(0, PER_SESSION)).map((s) => ({ ...s, again: false }));
}

/** Completar frases literales del material escribiendo la palabra que falta. */
export function GapFill({ courseId, topicId, items }: TechniqueProps) {
  const all = useMemo(() => items.flatMap((item) => { const gap = makeGap(item); return gap ? [{ item, gap }] : []; }), [items]);
  const known = useMemo(() => vocabulary(items.flatMap((i) => [i.front, i.back ?? "", i.source && !("deleted" in i.source) ? (i.source.quote ?? "") : ""])), [items]);
  const [queue, setQueue] = useState<Step[] | null>(null);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [at, setAt] = useState(0);
  const [results, setResults] = useState<ItemResult[]>([]);
  const { begin, finish, failed, retry } = useTechniqueSession("completar", courseId, topicId);

  function start() {
    begin();
    // «Hacer otras» trae frases nuevas mientras queden.
    const fresh = all.filter((s) => !seen.has(quoteOf(s)));
    const next = pick(fresh.length ? fresh : all);
    setSeen(new Set([...(fresh.length ? seen : []), ...next.map(quoteOf)]));
    setQueue(next);
    setAt(0);
    setResults([]);
  }

  if (all.length === 0) {
    return (
      <EmptyState title="Aún no hay frases para completar" action={<Link href={`/estudio/${courseId}/flashcards`} className={btnSecondary}>Crear flashcards</Link>}>
        Las frases salen de las citas de tus tarjetas, mientras el archivo siga en el curso. Con más tarjetas {topicId ? "de este tema " : ""}aparecerán aquí.
      </EmptyState>
    );
  }
  if (!queue) {
    const n = Math.min(PER_SESSION, new Set(all.map(quoteOf)).size);
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="max-w-prose">{n === 1 ? "1 frase" : `${n} frases`} de tu material. No importan las tildes ni las mayúsculas, y se perdona una errata en palabras largas, pero nunca en cifras ni unidades.</p>
        <button type="button" className={btnPrimary} onClick={start}>Empezar</button>
      </div>
    );
  }
  if (at >= queue.length) {
    const right = results.filter((r) => r.score === 1).length;
    const hinted = results.filter((r) => r.score === 0.5).length;
    return (
      <SessionEnd title={`Completaste ${right} de ${results.length} sin ayuda`} values={results.map((r) => r.score)} courseId={courseId} failed={failed} onRetry={retry} onAgain={start} again="Hacer otras">
        {right === results.length
          ? <p>Todas a la primera.</p>
          : <p className="max-w-prose">{hinted > 0 && `${hinted === 1 ? "1 más salió" : `${hinted} más salieron`} con pista. `}Las que fallaste volvieron al final como práctica y no cambian el resultado.</p>}
      </SessionEnd>
    );
  }

  function next(score: number) {
    if (!queue) return;
    const step = queue[at];
    const all = step.again ? results : [...results, { item_id: step.item.id, score }];
    const steps = !step.again && score === 0 ? [...queue, { ...step, again: true }] : queue;
    setResults(all);
    setQueue(steps);
    setAt(at + 1);
    if (at + 1 >= steps.length) finish({ results: all });
  }
  return <Sentence key={at} step={queue[at]} at={at + 1} total={queue.length} known={known} courseId={courseId} onNext={next} />;
}

function Sentence({ step, at, total, known, courseId, onNext }: { step: Step; at: number; total: number; known: ReadonlySet<string>; courseId: string; onNext: (score: number) => void }) {
  const { gap, item } = step;
  const [value, setValue] = useState("");
  const [letter, setLetter] = useState(false);
  const [question, setQuestion] = useState(false);
  const [result, setResult] = useState<GapVerdict | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    // Así Enter comprueba y otro Enter pasa a la siguiente.
    if (result) nextBtn.current?.focus();
  }, [result]);

  function check(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return input.current?.focus();
    setResult(checkGap(value, gap.answer, known));
  }
  const score = result?.ok ? (letter || question ? 0.5 : 1) : 0;
  const source = item.source && !("deleted" in item.source) ? { ...item.source, quote: null } : item.source;

  return (
    <div className="flex flex-col gap-4">
    <SessionBar at={at} total={total} what="Frase" courseId={courseId} />
    <form onSubmit={check} className={`${card} flex flex-col gap-5 p-5 sm:p-7`}>
      {step.again && <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Segunda vuelta, no cuenta para el resultado</p>}
      <p className="font-serif text-xl leading-[2.4] break-words">
        {gap.before}
        {result ? (
          <mark className="font-semibold">{gap.answer}</mark>
        ) : (
          <input
            ref={input}
            aria-label="Palabra que falta"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            style={{ width: `${Math.max(gap.answer.length, 4) + 3}ch` }}
            className="min-h-11 max-w-full rounded-md border-b-2 border-zinc-500 px-2 text-center focus:border-blue-600 focus:outline-2 focus:outline-blue-500 dark:border-zinc-400"
          />
        )}
        {gap.after}
      </p>

      {(letter || question) && (
        <div aria-live="polite" className="flex flex-col gap-1">
          {letter && <p>Empieza con <strong className="font-serif">{gap.answer[0]}</strong>{gap.answer.includes(" ") && ` y son ${gap.answer.split(/\s+/).length} palabras`}.</p>}
          {question && <p>Responde a: <span className="font-serif"><RichText text={item.front} /></span></p>}
        </div>
      )}

      <div role="status" className="flex flex-col gap-2 empty:hidden">
        {result && (
          <>
            <p className="text-lg font-bold">{result.ok ? "¡Correcto!" : "No era esa."}</p>
            {result.ok && result.spelling && <p>Se escribe <strong className="font-serif">{gap.answer}</strong>.</p>}
            {!result.ok && value.trim() && <p>Escribiste «<span className="font-serif">{value.trim()}</span>». Era <strong className="font-serif">{gap.answer}</strong>.</p>}
            {!result.ok && !value.trim() && <p>Era <strong className="font-serif">{gap.answer}</strong>.</p>}
          </>
        )}
      </div>
      {result && <SourceNote source={source} courseId={courseId} />}

      {result ? (
        <div className={footAction}><button ref={nextBtn} type="button" className={btnPrimary} onClick={() => onNext(score)}>{at === total && (result.ok || step.again) ? "Ver resultado" : "Siguiente"}</button></div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className={btnPrimary}>Comprobar</button>
          {!letter && <button type="button" className={btnSecondary} onClick={() => { setLetter(true); input.current?.focus(); }}>Primera letra</button>}
          {!question && <button type="button" className={btnSecondary} onClick={() => { setQuestion(true); input.current?.focus(); }}>Ver la pregunta</button>}
          <button type="button" className={btnSecondary} onClick={() => { setValue(""); setResult({ ok: false, spelling: false }); }}>No la sé</button>
          <p className={`w-full text-sm ${muted}`}>Con pista cuenta la mitad.</p>
        </div>
      )}
    </form>
    </div>
  );
}
