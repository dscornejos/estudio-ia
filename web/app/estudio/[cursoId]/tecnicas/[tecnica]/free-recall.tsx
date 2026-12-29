"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { RichText } from "@/components/practice/rich-text";
import { btnPrimary, btnSecondary, card, EmptyState, field, muted } from "@/components/study-ui";
import { SessionEnd, SessionBar, useTechniqueSession, type TechniqueProps } from "@/components/techniques/session";
import { markIdea, MIN_IDEAS, recallIdeas, recallTopics, type Mark } from "@/lib/study/recall";
import type { TechniqueItem } from "@/lib/study/technique-material";
import { techniqueHref } from "@/lib/study/techniques";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const MARKS: { value: Mark; label: string }[] = [
  { value: 0, label: "Me faltó" },
  { value: 0.5, label: "A medias" },
  { value: 1, label: "La mencioné" },
];

/** Recuerdo libre: escribir sin pistas, comparar con las tarjetas del tema y repetir lo que faltó. */
export function FreeRecall(props: TechniqueProps) {
  const { courseId, topicId, topics, items } = props;
  const ideas = useMemo(() => recallIdeas(items), [items]);
  const options = useMemo(() => (topicId ? [] : recallTopics(topics, items)), [topicId, topics, items]);

  if (!topicId && options.length > 0) {
    return (
      <section aria-labelledby="elige" className="flex flex-col gap-3">
        <h3 id="elige" className="text-lg font-bold">¿Qué tema quieres recordar?</h3>
        <ul className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700`}>
          {options.map((t) => (
            <li key={t.id}>
              <Link href={techniqueHref(courseId, "recuerdo-libre", t.id)} className="flex min-h-14 items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 sm:px-5 dark:hover:bg-zinc-800">
                <span className="font-serif text-lg font-semibold">{t.name}</span>
                <span className={`shrink-0 text-sm ${muted}`}>{t.strength === null ? "Sin practicar" : `${Math.round(t.strength * 100)}% de acierto`}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  if (ideas.length < MIN_IDEAS) {
    return (
      <EmptyState
        title={topicId ? "Este tema tiene pocas tarjetas" : "Aún no hay tarjetas suficientes"}
        action={<Link href={`/estudio/${courseId}/flashcards`} className={btnSecondary}>Crear flashcards</Link>}
      >
        Hacen falta al menos {MIN_IDEAS} tarjetas para comparar lo que escribas con tu material.
      </EmptyState>
    );
  }
  return <Recall courseId={courseId} topicId={topicId} name={topics.find((t) => t.id === topicId)?.name ?? null} ideas={ideas} />;
}

function Recall({ courseId, topicId, name, ideas }: { courseId: string; topicId: string | null; name: string | null; ideas: TechniqueItem[] }) {
  const key = `estudiora:recuerdo:${courseId}:${topicId ?? "todos"}`;
  const [stage, setStage] = useState<"escribir" | "comparar" | "fin" | "pistas">("escribir");
  const [text, setText] = useState("");
  const [writing, setWriting] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [rows, setRows] = useState<{ item: TechniqueItem; mark: Mark }[]>([]);
  const [reviewed, setReviewed] = useState(false);
  const { begin, finish, failed, retry } = useTechniqueSession("recuerdo-libre", courseId, topicId);

  // Borrador: si se recarga la página, lo escrito sigue ahí. Vive solo en esta pestaña.
  useEffect(() => {
    let saved = "";
    try {
      saved = sessionStorage.getItem(key) ?? "";
    } catch {
      /* sin almacenamiento: se empieza en blanco */
    }
    if (!saved) return;
    begin();
    // Solo existe en el navegador: leerlo al dibujar rompería la hidratación.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText((cur) => cur || saved);
    setWriting(true);
  }, [key, begin]);

  useEffect(() => {
    if (!writing || stage !== "escribir") return;
    const t0 = Date.now() - seconds * 1000;
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
    // El tiempo ya transcurrido solo importa al arrancar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writing, stage]);

  function store(v: string) {
    try {
      if (v) sessionStorage.setItem(key, v);
      else sessionStorage.removeItem(key);
    } catch {
      /* modo privado: se sigue sin borrador */
    }
  }
  function write(v: string) {
    if (!writing) {
      begin();
      setWriting(true);
    }
    setText(v);
    store(v);
  }
  function compare() {
    if (!writing) begin();
    setRows(ideas.map((item) => ({ item, mark: markIdea(text, item) })).sort((a, b) => a.mark - b.mark));
    setStage("comparar");
  }
  function done() {
    finish({ results: rows.map((r) => ({ item_id: r.item.id, score: r.mark })) });
    store("");
    setReviewed(false);
    setStage("fin");
  }
  function restart() {
    setText("");
    setSeconds(0);
    setWriting(false);
    setRows([]);
    setStage("escribir");
  }

  const missing = rows.filter((r) => r.mark < 1).map((r) => r.item);

  if (stage === "escribir") {
    return (
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          compare();
        }}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <label htmlFor="recuerdo" className="text-lg font-bold">
            Escribe todo lo que recuerdes{name ? <> de <span className="font-serif">{name}</span></> : " del curso"}
          </label>
          <span role="timer" aria-label="Tiempo escribiendo" className={`text-sm tabular-nums ${muted}`}>{clock(seconds)}</span>
        </div>
        <textarea
          id="recuerdo"
          aria-describedby="recuerdo-ayuda"
          rows={12}
          value={text}
          onChange={(e) => write(e.target.value)}
          className={`${field} min-h-64 px-4 py-3 font-serif text-lg leading-relaxed`}
        />
        <p id="recuerdo-ayuda" className={`max-w-prose ${muted}`}>
          Frases sueltas, sin orden y sin mirar tus apuntes. Cuando creas que ya no hay más, espera un minuto: suele salir algo.
        </p>
        <button type="submit" className={`${btnPrimary} self-start`}>Terminé</button>
      </form>
    );
  }

  if (stage === "comparar") {
    return (
      <section aria-labelledby="compara" className="flex animate-fade-up flex-col gap-5">
        <h3 id="compara" tabIndex={-1} ref={focusOnce} className="text-xl font-bold focus:outline-none">Compara con tu material</h3>
        <p className="max-w-prose">
          Buscamos tus palabras en {ideas.length} ideas del material. Es una comparación de palabras, no de significado: si lo dijiste de otra forma, corrige la marca.
        </p>
        <details className={`${card} p-4`} open={text.trim() !== "" && text.length < 600}>
          <summary className="font-semibold">Lo que escribiste</summary>
          <p className="mt-2 font-serif whitespace-pre-line break-words">{text.trim() || "Nada esta vez. No pasa nada: ahora sabes por dónde empezar."}</p>
        </details>
        <ol className="flex flex-col gap-4">
          {rows.map((r, i) => (
            <li key={r.item.id} className={`${card} flex flex-col gap-3 p-4 sm:p-5`}>
              <p className="font-serif text-lg font-semibold"><RichText text={r.item.front} /></p>
              <p className="font-serif text-lg"><RichText text={r.item.back ?? ""} /></p>
              <SourceNote source={r.item.source} courseId={courseId} />
              <div role="group" aria-label={`Idea ${i + 1}: ¿la recordaste?`} className="flex flex-wrap gap-2">
                {MARKS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    aria-pressed={r.mark === m.value}
                    onClick={() => setRows((cur) => cur.map((x) => (x.item.id === r.item.id ? { ...x, mark: m.value } : x)))}
                    className={`${btnSecondary} px-4 text-sm aria-pressed:border-blue-600 aria-pressed:bg-blue-100 dark:aria-pressed:border-blue-400 dark:aria-pressed:bg-blue-900`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ol>
        <div className="sticky bottom-(--barra) z-10 -mx-4 border-t border-zinc-300 bg-background px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:p-0 dark:border-zinc-700">
          <button type="button" className={`${btnPrimary} w-full sm:w-auto`} onClick={done}>Ver mi resultado</button>
        </div>
      </section>
    );
  }

  if (stage === "pistas") {
    return <Cued items={missing} courseId={courseId} onDone={() => { setReviewed(true); setStage("fin"); }} />;
  }

  const full = rows.filter((r) => r.mark === 1).length;
  const half = rows.filter((r) => r.mark === 0.5).length;
  const pending = missing.length > 0 && !reviewed;
  return (
    <SessionEnd
      title={reviewed ? "Repasaste lo que te faltó" : `Recordaste ${full} de ${rows.length} ideas`}
      values={reviewed ? rows.map(() => 1) : rows.map((r) => r.mark)}
      courseId={courseId}
      failed={failed}
      onRetry={retry}
      again={pending ? "Repasar lo que faltó" : "Empezar de nuevo"}
      onAgain={pending ? () => setStage("pistas") : restart}
    >
      <p className="max-w-prose">
        {reviewed
          ? "Vuelve a escribir este tema dentro de un par de días: ahí se nota qué se quedó."
          : pending
            ? `${half > 0 ? `${half === 1 ? "1 quedó" : `${half} quedaron`} a medias. ` : ""}Repásalas ahora con la pregunta como pista, mientras tienes fresco qué te faltó.`
            : "Sin pistas y completo. Repítelo en unos días para comprobar que se mantiene."}
      </p>
    </SessionEnd>
  );
}

const focusOnce = (el: HTMLElement | null) => el?.focus();

/** Segunda vuelta de lo que faltó, con la pregunta como pista. Es práctica: no cambia el resultado. */
function Cued({ items, courseId, onDone }: { items: TechniqueItem[]; courseId: string; onDone: () => void }) {
  const [queue, setQueue] = useState(items);
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(false);
  const question = useRef<HTMLHeadingElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const item = queue[at];
  useEffect(() => {
    (shown ? answer : question).current?.focus();
  }, [at, shown]);

  function next(knew: boolean) {
    // Lo que aún no sale vuelve una sola vez al final.
    const again = !knew && at < items.length;
    if (again) setQueue((q) => [...q, item]);
    if (at + 1 >= queue.length + (again ? 1 : 0)) return onDone();
    setShown(false);
    setAt(at + 1);
  }

  return (
    <div className="flex flex-col gap-4">
    <SessionBar at={at + 1} total={queue.length} what="Idea" courseId={courseId} onExit={onDone} />
    <section aria-labelledby="pista" className={`${card} flex flex-col gap-5 p-5 sm:p-7`}>
      <h3 id="pista" ref={question} tabIndex={-1} className="font-serif text-xl font-semibold focus:outline-none"><RichText text={item.front} /></h3>
      {shown ? (
        <>
          <div ref={answer} tabIndex={-1} className="flex flex-col gap-3 focus:outline-none">
            <p className="font-serif text-lg"><RichText text={item.back ?? ""} /></p>
            <SourceNote source={item.source} courseId={courseId} />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={btnPrimary} onClick={() => next(true)}>Ahora sí la recordé</button>
            <button type="button" className={btnSecondary} onClick={() => next(false)}>Todavía no</button>
          </div>
        </>
      ) : (
        <>
          <p className={muted}>Respóndela para ti antes de mirar.</p>
          <button type="button" className={`${btnPrimary} self-start`} onClick={() => setShown(true)}>Ver respuesta</button>
        </>
      )}
    </section>
    </div>
  );
}
