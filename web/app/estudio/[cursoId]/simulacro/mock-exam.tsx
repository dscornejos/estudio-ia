"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GenerateButton } from "@/components/generation/generate-button";
import { SourceNote } from "@/components/generation/source-note";
import { MathText } from "@/components/math-text";
import { btnPrimary, btnSecondary, EmptyState, ListSkeleton } from "@/components/study-ui";
import { apiJson, type ApiCorrection, type ApiMock, type ApiMockSummary } from "@/lib/generation/client";
import { tutorHref } from "@/lib/tutor/client";

type Phase = "loading" | "empty" | "intro" | "running" | "done";

function fmt(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function MockExam({ cursoId }: { cursoId: string }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [mock, setMock] = useState<ApiMock | null>(null);
  const [list, setList] = useState<ApiMockSummary[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [onlyMissed, setOnlyMissed] = useState(false);
  const [attemptId, setAttemptId] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [left, setLeft] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [correction, setCorrection] = useState<ApiCorrection | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);

  const load = useCallback(async () => {
    try {
      const { mocks } = await apiJson<{ mocks: ApiMockSummary[] }>(`/api/courses/${cursoId}/mocks`);
      if (mocks.length === 0) {
        setPhase("empty");
        return;
      }
      setList(mocks);
      setMock(await apiJson<ApiMock>(`/api/mocks/${mocks[0].id}`));
      setPhase("intro");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar el simulacro.");
      setPhase((p) => (p === "loading" ? "empty" : p));
    }
  }, [cursoId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const submit = useCallback(
    async (expired: boolean) => {
      if (submitting.current || !attemptId) return;
      submitting.current = true;
      setBusy(true);
      setTimedOut(expired);
      try {
        setCorrection(await apiJson<ApiCorrection>(`/api/attempts/${attemptId}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ answers }),
        }));
        setError("");
        setPhase("done");
      } catch (e) {
        // Se conservan las respuestas para reintentar el envío.
        setError(e instanceof Error ? e.message : "No se pudo enviar.");
        submitting.current = false;
      } finally {
        setBusy(false);
      }
    },
    [attemptId, answers],
  );

  // Un solo temporizador que mide contra una hora límite: si la pestaña se duerme, no se atrasa.
  // Avisos solo a 5 y 1 minutos. Al agotarse el tiempo se envía lo respondido; el servidor también
  // controla el plazo (intento marcado "fuera de tiempo").
  const deadline = useRef(0);
  const expired = phase === "running" && left <= 0;
  useEffect(() => {
    if (phase !== "running") return;
    const id = setInterval(() => {
      const next = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setLeft((prev) => {
        for (const mark of [300, 60]) {
          if (prev > mark && next <= mark && next > 0) setAnnounce(`Quedan ${mark / 60} minuto${mark === 60 ? "" : "s"}.`);
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (expired) void submit(true);
  }, [expired, submit]);

  useEffect(() => {
    if (phase === "done") headingRef.current?.focus();
  }, [phase]);

  // Salir a mitad de un simulacro perdería las respuestas: el navegador pide confirmación.
  useEffect(() => {
    if (phase !== "running") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [phase]);

  async function choose(id: string) {
    setBusy(true);
    try {
      setMock(await apiJson<ApiMock>(`/api/mocks/${id}`));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo abrir el simulacro.");
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    if (!mock) return;
    setBusy(true);
    try {
      const a = await apiJson<{ id: string }>(`/api/mocks/${mock.id}/attempts`, { method: "POST" });
      submitting.current = false;
      setAttemptId(a.id);
      setAnswers({});
      setTimedOut(false);
      setConfirming(false);
      setOnlyMissed(false);
      deadline.current = Date.now() + mock.time_limit_min * 60_000;
      setLeft(mock.time_limit_min * 60);
      setError("");
      setPhase("running");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo empezar el simulacro.");
    } finally {
      setBusy(false);
    }
  }

  const errorLine = error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>;
  const generator = (label: string) => (
    <GenerateButton endpoint={`/api/courses/${cursoId}/mocks`} label={label} what="tu simulacro" resume={{ courseId: cursoId, kind: "mock" }} counts={[10, 20, 40]} onDone={() => void load().then(() => setPhase("intro"))} />
  );

  if (phase === "loading") return <ListSkeleton label="Cargando simulacro…" rows={1} />;

  if (phase === "empty") {
    return (
      <div className="flex flex-col gap-3">
        {errorLine}
        <EmptyState title="Aún no hay simulacros" action={generator("Generar simulacro")}>
          Sube un examen pasado para imitar su formato; si no hay, usaremos tu material y la metodología de la materia.
        </EmptyState>
      </div>
    );
  }
  if (!mock) return null;

  if (phase === "intro") {
    return (
      <div className="flex flex-col gap-4 rounded-lg border border-zinc-300 p-6 dark:border-zinc-700">
        {list.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            Simulacro
            <select value={mock.id} disabled={busy} onChange={(e) => void choose(e.target.value)} className="rounded-md border border-zinc-400 px-2 py-2 dark:bg-zinc-900">
              {list.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
          </label>
        )}
        <h3 className="font-semibold">{mock.title}</h3>
        <p>{mock.questions.length} {mock.questions.length === 1 ? "pregunta" : "preguntas"} · {mock.time_limit_min} minutos. Si se acaba el tiempo, se envía lo que hayas respondido.</p>
        {mock.warnings.length > 0 && (
          <ul role="note" className="list-disc rounded-md border border-amber-700 p-3 pl-7">
            {mock.warnings.map((w) => <li key={w}>{w}</li>)}
          </ul>
        )}
        {errorLine}
        <div className="flex flex-wrap gap-4">
          <button type="button" className={btnPrimary} onClick={start} disabled={busy}>{busy ? "Preparando…" : "Empezar"}</button>
        </div>
        {generator("Generar otro simulacro")}
      </div>
    );
  }

  if (phase === "done" && correction) {
    const gradable = correction.questions.filter((q) => q.correct !== null).length;
    const selfGraded = correction.questions.length - gradable;
    const missed = correction.questions.filter((q) => q.correct === false).length;
    const max = correction.max_score ?? 0;
    const pct = max > 0 ? Math.round(((correction.score ?? 0) / max) * 100) : null;
    return (
      <div className="flex flex-col gap-4">
        <h3 ref={headingRef} tabIndex={-1} className="text-lg font-semibold">
          Resultado: {correction.score ?? 0} de {max} puntos{pct !== null && ` (${pct}%)`}
        </h3>
        {missed > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <p>Empieza por lo que fallaste: entender el error es lo que más sube tu nota.</p>
            <button type="button" className={btnSecondary} aria-pressed={onlyMissed} onClick={() => setOnlyMissed((v) => !v)}>
              {onlyMissed ? "Ver todas" : `Ver solo ${missed === 1 ? "la fallada" : `las ${missed} falladas`}`}
            </button>
          </div>
        )}
        {selfGraded > 0 && (
          <p>{selfGraded} {selfGraded === 1 ? "pregunta es abierta" : "preguntas son abiertas"}: compara tu respuesta con la modelo, no suman al puntaje.</p>
        )}
        {correction.late && !timedOut && <p role="status" className="rounded-md border border-amber-700 p-3">Enviado fuera de tiempo: no cuenta para tu progreso.</p>}
        {timedOut && <p role="status" className="rounded-md border border-amber-700 p-3">Se acabó el tiempo. Enviamos lo que alcanzaste a responder.</p>}
        <ol className="flex flex-col gap-4">
          {correction.questions.map((q, i) => onlyMissed && q.correct !== false ? null : (
            <li key={q.item.id} className="flex flex-col gap-2 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
              <p className="font-medium">{i + 1}. <MathText text={q.item.front} /></p>
              <p className={q.correct === null ? "" : q.correct ? "text-green-800 dark:text-green-300" : "text-red-800 dark:text-red-300"}>
                {q.answer === null || q.answer === ""
                  ? "Sin responder"
                  : q.correct === null
                    ? <>Tu respuesta: <MathText text={q.answer} /></>
                    : q.correct
                      ? "Correcta"
                      : <>Incorrecta: elegiste «<MathText text={q.answer} />»</>}
              </p>
              <p>Respuesta {q.correct === null ? "modelo" : "correcta"}: <MathText text={q.item.back ?? ""} /></p>
              {q.item.solution_steps.length > 0 && (
                <ol className="list-decimal pl-6">{q.item.solution_steps.map((s, si) => <li key={si}><MathText text={s} /></li>)}</ol>
              )}
              <SourceNote source={q.item.source} />
              {/* En otra pestaña: esta corrección no se puede volver a abrir. */}
              <a href={tutorHref(cursoId, q.item.id, { options: q.item.options, answer: q.answer })} target="_blank" rel="noopener" className="self-start py-1 text-sm underline underline-offset-2">
                Preguntar al tutor<span className="sr-only"> por la pregunta {i + 1} (se abre en otra pestaña)</span>
              </a>
            </li>
          ))}
        </ol>
        <button type="button" className={`${btnPrimary} self-start`} onClick={() => { setCorrection(null); setPhase("intro"); }}>
          Hacer otro intento
        </button>
      </div>
    );
  }

  const answered = Object.values(answers).filter((a) => a.trim() !== "").length;
  const blank = mock.questions.length - answered;
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (blank > 0 && !confirming) setConfirming(true);
        else void submit(false);
      }}
    >
      <div className="sticky top-0 flex items-center justify-between bg-[var(--background)] py-2">
        <p className="font-medium">Tiempo restante: <span>{fmt(Math.max(0, left))}</span></p>
        <p className="text-sm">{answered} de {mock.questions.length} respondidas</p>
      </div>
      <p role="status" className="sr-only">{announce}</p>
      <fieldset disabled={left <= 0 || busy} className="contents">
      {mock.questions.map(({ item }, i) => (
        <fieldset key={item.id} className="flex flex-col gap-2">
          <legend className="mb-2 font-medium">{i + 1}. <MathText text={item.front} /></legend>
          {item.type === "mcq" && item.options.length > 0 ? (
            item.options.map((opt) => (
              <label key={opt} className="flex cursor-pointer items-center gap-3 rounded-md border border-zinc-300 p-3 has-[:checked]:border-blue-700 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-600 dark:border-zinc-700">
                <input type="radio" name={item.id} checked={answers[item.id] === opt} onChange={() => setAnswers((a) => ({ ...a, [item.id]: opt }))} />
                <MathText text={opt} />
              </label>
            ))
          ) : (
            <textarea
              aria-label={`Tu respuesta a la pregunta ${i + 1}`}
              rows={4}
              maxLength={4000}
              className="rounded-md border border-zinc-400 p-3 dark:bg-transparent"
              value={answers[item.id] ?? ""}
              onChange={(e) => setAnswers((a) => ({ ...a, [item.id]: e.target.value }))}
            />
          )}
        </fieldset>
      ))}
      </fieldset>
      {errorLine}
      {confirming && blank > 0 && !busy && (
        <p role="alert" className="rounded-md border border-amber-700 p-3">
          Te {blank === 1 ? "falta 1 pregunta" : `faltan ${blank} preguntas`} por responder. Puedes completarlas o enviar así.
        </p>
      )}
      <button type="submit" className={`${btnPrimary} self-start`} disabled={busy}>{busy ? "Enviando…" : confirming && blank > 0 ? "Enviar de todos modos" : "Enviar respuestas"}</button>
    </form>
  );
}
