"use client";

import { useEffect, useRef, useState } from "react";
import { btnPrimary, CitationChip } from "@/components/study-ui";
import type { Mock } from "@/lib/study/types";

type Phase = "intro" | "running" | "done";

function fmt(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function MockExam({ mock }: { mock: Mock }) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [left, setLeft] = useState(mock.minutes * 60);
  const [timedOut, setTimedOut] = useState(false);
  const [announce, setAnnounce] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Un solo temporizador. Avisos de tiempo solo a 5 y 1 minutos (no cada segundo).
  // Al agotarse el tiempo se envía lo respondido.
  useEffect(() => {
    if (phase !== "running") return;
    const id = setInterval(() => {
      setLeft((l) => {
        const next = l - 1;
        if (next === 300 || next === 60) setAnnounce(`Quedan ${next / 60} minuto${next === 60 ? "" : "s"}.`);
        if (next <= 0) {
          setTimedOut(true);
          setPhase("done");
        }
        return Math.max(0, next);
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase === "done") headingRef.current?.focus();
  }, [phase]);

  if (phase === "intro") {
    return (
      <div className="flex flex-col gap-4 rounded-lg border border-zinc-300 p-6 dark:border-zinc-700">
        <h3 className="font-semibold">{mock.title}</h3>
        <p>{mock.questions.length} preguntas · {mock.minutes} minutos. Si se acaba el tiempo, se envía lo que hayas respondido.</p>
        <button type="button" className={`${btnPrimary} self-start`} onClick={() => setPhase("running")}>Empezar</button>
      </div>
    );
  }

  if (phase === "done") {
    const score = mock.questions.filter((q) => answers[q.id] === q.correct).length;
    return (
      <div className="flex flex-col gap-4">
        <h3 ref={headingRef} tabIndex={-1} className="text-lg font-semibold">
          Resultado: {score} de {mock.questions.length}
        </h3>
        {timedOut && <p role="status" className="rounded-md border border-amber-700 p-3">Se acabó el tiempo. Enviamos lo que alcanzaste a responder.</p>}
        <ol className="flex flex-col gap-4">
          {mock.questions.map((q, i) => {
            const given = answers[q.id];
            const ok = given === q.correct;
            return (
              <li key={q.id} className="flex flex-col gap-2 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
                <p className="font-medium">{i + 1}. {q.prompt}</p>
                <p className={ok ? "text-green-800 dark:text-green-300" : "text-red-800 dark:text-red-300"}>
                  {given === undefined ? "Sin responder" : ok ? "Correcta" : `Incorrecta: elegiste «${q.options[given]}»`}
                </p>
                <p>Respuesta correcta: {q.options[q.correct]}. {q.explanation}</p>
                <CitationChip source={q.source} />
              </li>
            );
          })}
        </ol>
        <button type="button" className={`${btnPrimary} self-start`} onClick={() => { setAnswers({}); setLeft(mock.minutes * 60); setTimedOut(false); setPhase("intro"); }}>
          Hacer otro intento
        </button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        setPhase("done");
      }}
    >
      <div className="sticky top-0 flex items-center justify-between bg-[var(--background)] py-2">
        <p className="font-medium">Tiempo restante: <span>{fmt(Math.max(0, left))}</span></p>
        <p className="text-sm">{Object.keys(answers).length} de {mock.questions.length} respondidas</p>
      </div>
      <p role="status" className="sr-only">{announce}</p>
      {mock.questions.map((q, i) => (
        <fieldset key={q.id} className="flex flex-col gap-2">
          <legend className="mb-2 font-medium">{i + 1}. {q.prompt}</legend>
          {q.options.map((opt, oi) => (
            <label key={opt} className="flex cursor-pointer items-center gap-3 rounded-md border border-zinc-300 p-3 has-[:checked]:border-blue-700 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-600 dark:border-zinc-700">
              <input type="radio" name={q.id} checked={answers[q.id] === oi} onChange={() => setAnswers((a) => ({ ...a, [q.id]: oi }))} />
              {opt}
            </label>
          ))}
        </fieldset>
      ))}
      <button type="submit" className={`${btnPrimary} self-start`}>Enviar respuestas</button>
    </form>
  );
}
