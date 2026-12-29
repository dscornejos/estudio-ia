"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { looksMath, MathField } from "@/components/practice/math-field";
import { letter } from "@/components/practice/review";
import { RichText } from "@/components/practice/rich-text";
import { btnPrimary, field, linkBtn, muted, warning } from "@/components/study-ui";
import { useFocusChrome } from "@/components/use-focus-chrome";
import { apiJson, postJson, type ApiCorrection, type ApiMock } from "@/lib/generation/client";
import { clearDraft, readDraft, saveDraft } from "./draft";

function fmt(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h > 0 ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
}

const secondsLeft = (endsAt: number) => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));

type Props = {
  mock: ApiMock;
  attemptId: string;
  /** Hora límite (ms de este reloj). Es fija: al volver a la pantalla el tiempo no se reinicia. */
  endsAt: number;
  onDone: (correction: ApiCorrection, timedOut: boolean) => void;
  /** Salir sin entregar: el borrador queda guardado y el tiempo sigue. */
  onExit: () => void;
};

/** Simulacro en curso: cronómetro, mapa de preguntas, marcas para revisar y borrador guardado. */
export function MockRunner({ mock, attemptId, endsAt, onDone, onExit }: Props) {
  useFocusChrome(true);
  const [draft, setDraft] = useState(() => readDraft(attemptId));
  const [left, setLeft] = useState(() => secondsLeft(endsAt));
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
  useEffect(() => {
    const id = setInterval(() => {
      const next = secondsLeft(endsAt);
      setLeft((prev) => {
        for (const mark of [300, 60]) {
          if (prev > mark && next <= mark && next > 0) setAnnounce(`Quedan ${mark / 60} minuto${mark === 60 ? "" : "s"}.`);
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [endsAt]);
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
      <div className="sticky top-0 z-10 -mx-4 -mt-3 flex flex-col gap-2 bg-noche px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 text-white sm:mx-0 sm:mt-0 sm:rounded-b-xl sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <p>
            <span className="sr-only">Tiempo restante: </span>
            <span className={`rounded-lg text-2xl font-bold tabular-nums ${left <= 60 ? "bg-franja px-2.5 py-0.5" : left <= 300 ? "bg-resaltador px-2.5 py-0.5 text-zinc-950" : ""}`}>{fmt(Math.max(0, left))}</span>
          </p>
          <p className="ml-auto">{answered} de {mock.questions.length}<span className="sr-only sm:not-sr-only"> respondidas</span></p>
          <button type="button" disabled={busy} onClick={onExit} className="min-h-11 rounded-lg px-2 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-white">Salir</button>
        </div>
        <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-white/20">
          <div className="h-full origin-left bg-boreal transition-transform duration-1000 ease-linear" style={{ transform: `scaleX(${Math.min(1, Math.max(0, left / (mock.time_limit_min * 60)))})` }} />
        </div>
        <nav aria-label="Ir a una pregunta" className="-mx-1 flex gap-1.5 overflow-x-auto p-1">
          {mock.questions.map(({ item }, i) => {
            const flag = marked.includes(item.id);
            return (
              <a
                key={item.id}
                href={`#pregunta-${i + 1}`}
                aria-label={`Pregunta ${i + 1}, ${isAnswered(item.id) ? "respondida" : "sin responder"}${flag ? ", marcada para revisar" : ""}`}
                className={`relative flex h-9 min-w-9 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-white ${isAnswered(item.id) ? "border-blue-400 bg-blue-400 text-zinc-950" : "border-white/40 hover:border-white"} ${flag ? "ring-2 ring-amber-300" : ""}`}
              >
                {i + 1}
              </a>
            );
          })}
        </nav>
      </div>
      <h3 className="font-serif text-2xl font-semibold">{mock.title}</h3>
      <p role="status" className="sr-only">{announce}</p>
      <fieldset disabled={expired || busy} className="contents">
        {mock.questions.map(({ item }, i) => (
          <fieldset key={item.id} id={`pregunta-${i + 1}`} className="flex min-w-0 scroll-mt-36 flex-col gap-2.5 border-b border-zinc-300 pb-8 last:border-0 last:pb-0 dark:border-zinc-700">
            <legend className="mb-3 w-full font-serif text-xl leading-snug font-semibold"><span>{i + 1}. </span><RichText text={item.front} /></legend>
            {item.type === "mcq" && item.options.length > 0 ? (
              item.options.map((opt, oi) => (
                <label key={oi} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-[0.625rem] border border-zinc-300 bg-surface px-4 py-3 font-serif text-[1.05rem] transition-colors hover:border-zinc-500 has-[:checked]:border-blue-600 has-[:checked]:bg-blue-100 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue-500 dark:border-zinc-600 dark:has-[:checked]:border-blue-400 dark:has-[:checked]:bg-blue-900">
                  <input type="radio" className="mt-1.5" name={item.id} checked={answers[item.id] === opt} onChange={() => setAnswer(item.id, opt)} />
                  <span className="font-sans font-bold">{letter(oi)}</span>
                  <span className="min-w-0 flex-1"><RichText text={opt} /></span>
                </label>
              ))
            ) : item.type === "exercise" && looksMath(item.front) ? (
              <>
                <MathField label={`Tu respuesta a la pregunta ${i + 1}`} hideLabel rows={4} maxLength={4000} value={answers[item.id] ?? ""} onChange={(v) => setAnswer(item.id, v)} />
                <p className={`text-sm ${muted}`}>Escribe tus pasos si quieres y deja el resultado solo en la última línea: si es un número o una fórmula, se corrige al entregar.</p>
              </>
            ) : (
              <textarea
                aria-label={`Tu respuesta a la pregunta ${i + 1}`}
                rows={4}
                maxLength={4000}
                className={field}
                value={answers[item.id] ?? ""}
                onChange={(e) => setAnswer(item.id, e.target.value)}
              />
            )}
            <button type="button" aria-pressed={marked.includes(item.id)} onClick={() => toggleMark(item.id)} className={`${linkBtn} self-start py-1 text-sm`}>
              {marked.includes(item.id) ? "Quitar marca" : "Marcar para revisar"}<span className="sr-only"> la pregunta {i + 1}</span>
            </button>
          </fieldset>
        ))}
      </fieldset>
      {error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>}
      {confirming && !busy && !expired && (blank > 0 || marked.length > 0) && (
        <p role="alert" className={warning}>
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
