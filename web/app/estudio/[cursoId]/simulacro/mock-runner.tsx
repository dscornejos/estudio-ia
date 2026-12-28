"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { letter } from "@/components/practice/review";
import { RichText } from "@/components/practice/rich-text";
import { btnPrimary } from "@/components/study-ui";
import { apiJson, postJson, type ApiCorrection, type ApiMock } from "@/lib/generation/client";
import { clearDraft, readDraft, saveDraft } from "./draft";

function fmt(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h > 0 ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
}

type Props = {
  mock: ApiMock;
  attemptId: string;
  /** Milisegundos que quedaban al montar. */
  leftMs: number;
  onDone: (correction: ApiCorrection, timedOut: boolean) => void;
};

/** Simulacro en curso: cronómetro, mapa de preguntas, marcas para revisar y borrador guardado. */
export function MockRunner({ mock, attemptId, leftMs, onDone }: Props) {
  const [draft, setDraft] = useState(() => readDraft(attemptId));
  const [left, setLeft] = useState(Math.ceil(leftMs / 1000));
  const [confirming, setConfirming] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const { answers, marked } = draft;

  useEffect(() => saveDraft(attemptId, draft), [attemptId, draft]);

  const submit = useCallback(
    async (expired: boolean) => {
      if (submitting.current) return;
      submitting.current = true;
      setBusy(true);
      try {
        const c = await postJson<ApiCorrection>(`/api/attempts/${attemptId}`, { answers }, "PUT");
        clearDraft(attemptId);
        onDone(c, expired);
      } catch (e) {
        // Si llegó al servidor pero se perdió la respuesta, la corrección ya existe.
        const sent = await apiJson<ApiCorrection>(`/api/attempts/${attemptId}`).catch(() => null);
        if (sent) {
          clearDraft(attemptId);
          onDone(sent, expired);
          return;
        }
        // Se conservan las respuestas para reintentar el envío.
        setError(e instanceof Error ? e.message : "No se pudo enviar.");
        submitting.current = false;
        setBusy(false);
      }
    },
    [attemptId, answers, onDone],
  );

  // Un solo temporizador que mide contra una hora límite: si la pestaña se duerme, no se atrasa.
  // Avisos solo a 5 y 1 minutos. Al agotarse el tiempo se envía lo respondido; el servidor también
  // controla el plazo (intento marcado "fuera de tiempo").
  const deadline = useRef(0);
  useEffect(() => {
    deadline.current = Date.now() + leftMs;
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
  }, [leftMs]);
  const expired = left <= 0;
  const autoSent = useRef(false);
  useEffect(() => {
    if (!expired || autoSent.current) return;
    autoSent.current = true;
    void submit(true);
  }, [expired, submit]);

  const setAnswer = (id: string, value: string) => setDraft((d) => ({ ...d, answers: { ...d.answers, [id]: value } }));
  const toggleMark = (id: string) => setDraft((d) => ({ ...d, marked: d.marked.includes(id) ? d.marked.filter((m) => m !== id) : [...d.marked, id] }));
  const isAnswered = (id: string) => (answers[id] ?? "").trim() !== "";
  const answered = mock.questions.filter((q) => isAnswered(q.item.id)).length;
  const blank = mock.questions.length - answered;

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!expired && (blank > 0 || marked.length > 0) && !confirming) setConfirming(true);
        else void submit(expired);
      }}
    >
      <div className="sticky top-0 z-10 flex flex-col gap-2 border-b border-zinc-200 bg-[var(--background)] py-2 dark:border-zinc-800">
        <div className="flex items-center justify-between gap-3">
          <p className="font-medium">Tiempo restante: <span className="tabular-nums">{fmt(Math.max(0, left))}</span></p>
          <p className="text-sm">{answered} de {mock.questions.length} respondidas</p>
        </div>
        <nav aria-label="Ir a una pregunta" className="flex gap-1 overflow-x-auto p-1">
          {mock.questions.map(({ item }, i) => {
            const flag = marked.includes(item.id);
            return (
              <a
                key={item.id}
                href={`#pregunta-${i + 1}`}
                aria-label={`Pregunta ${i + 1}, ${isAnswered(item.id) ? "respondida" : "sin responder"}${flag ? ", marcada para revisar" : ""}`}
                className={`relative flex h-9 min-w-9 items-center justify-center rounded-md border text-sm tabular-nums ${isAnswered(item.id) ? "border-blue-700 bg-blue-700 text-white dark:bg-blue-600" : "border-zinc-300 dark:border-zinc-700"} ${flag ? "ring-2 ring-amber-500" : ""}`}
              >
                {i + 1}
              </a>
            );
          })}
        </nav>
      </div>
      <p role="status" className="sr-only">{announce}</p>
      <fieldset disabled={expired || busy} className="contents">
        {mock.questions.map(({ item }, i) => (
          <fieldset key={item.id} id={`pregunta-${i + 1}`} className="flex min-w-0 scroll-mt-28 flex-col gap-2">
            <legend className="mb-2 w-full"><span className="font-semibold">{i + 1}. </span><RichText text={item.front} /></legend>
            {item.type === "mcq" && item.options.length > 0 ? (
              item.options.map((opt, oi) => (
                <label key={oi} className="flex cursor-pointer items-start gap-3 rounded-md border border-zinc-300 p-3 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-600 dark:border-zinc-700 dark:has-[:checked]:bg-zinc-800">
                  <input type="radio" className="mt-1.5" name={item.id} checked={answers[item.id] === opt} onChange={() => setAnswer(item.id, opt)} />
                  <span className="font-medium">{letter(oi)}</span>
                  <span className="min-w-0 flex-1"><RichText text={opt} /></span>
                </label>
              ))
            ) : (
              <textarea
                aria-label={`Tu respuesta a la pregunta ${i + 1}`}
                rows={4}
                maxLength={4000}
                className="rounded-md border border-zinc-400 p-3 dark:bg-transparent"
                value={answers[item.id] ?? ""}
                onChange={(e) => setAnswer(item.id, e.target.value)}
              />
            )}
            <button type="button" aria-pressed={marked.includes(item.id)} onClick={() => toggleMark(item.id)} className="self-start py-1 text-sm underline underline-offset-2">
              {marked.includes(item.id) ? "Quitar marca" : "Marcar para revisar"}<span className="sr-only"> la pregunta {i + 1}</span>
            </button>
          </fieldset>
        ))}
      </fieldset>
      {error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>}
      {confirming && !busy && !expired && (blank > 0 || marked.length > 0) && (
        <p role="alert" className="rounded-md border border-amber-700 p-3">
          {blank > 0 && `Te ${blank === 1 ? "falta 1 pregunta" : `faltan ${blank} preguntas`} por responder. `}
          {marked.length > 0 && `Marcaste ${marked.length === 1 ? "1 pregunta" : `${marked.length} preguntas`} para revisar. `}
          Puedes volver a ellas o enviar así.
        </p>
      )}
      <button type="submit" className={`${btnPrimary} self-start`} disabled={busy}>
        {busy ? "Enviando…" : confirming && (blank > 0 || marked.length > 0) ? "Enviar de todos modos" : "Enviar respuestas"}
      </button>
    </form>
  );
}
