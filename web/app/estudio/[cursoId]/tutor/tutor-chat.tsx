"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Icon } from "@/components/icons";
import { MathText } from "@/components/math-text";
import { btnSecondary, card as cardBox, field, linkBtn, ListSkeleton, muted } from "@/components/study-ui";
import { api, ApiError } from "@/components/material/api";
import { tutorErrorMessage, type ApiTutorItem, type ApiTutorMessage, type ApiTutorSummary, type ApiTutorThread } from "@/lib/tutor/client";
import { MAX_MESSAGE_CHARS, type TutorMode } from "@/lib/tutor/types";
import { Reply } from "./reply";

/** Tarjeta o pregunta desde la que se abrió el tutor. */
export type FocusItem = ApiTutorItem & { chosen: { text: string; right: boolean } | null };

const MODES: { mode: TutorMode; label: string; hint: string; placeholder: string }[] = [
  { mode: "explicar", label: "Explícame", hint: "Te responde con lo que dice tu material y la página.", placeholder: "Escribe tu pregunta" },
  { mode: "guiar", label: "Guíame", hint: "Te da pistas y preguntas para que llegues tú a la respuesta.", placeholder: "Escribe qué quieres resolver o responde a la pregunta" },
  { mode: "feynman", label: "Lo explico yo", hint: "Explica el tema con tus palabras y te señala qué falta o está mal.", placeholder: "Explícalo con tus palabras" },
];

type Starter = { mode: TutorMode; text: string; label: string };

function starters(focus: FocusItem | null): Starter[] {
  if (!focus) {
    return [
      { mode: "explicar", label: "¿Cuáles son las ideas principales?", text: "¿Cuáles son las ideas principales de mi material?" },
      { mode: "guiar", label: "Hazme preguntas sobre un tema", text: "Hazme preguntas para comprobar si entiendo " },
      { mode: "feynman", label: "Quiero explicar un tema", text: "" },
    ];
  }
  return [
    {
      mode: "explicar",
      label: !focus.chosen ? "¿Por qué es esa la respuesta?" : focus.chosen.right ? "¿Por qué es correcta?" : "¿Por qué mi respuesta no es correcta?",
      text: focus.chosen ? `Elegí «${focus.chosen.text}». ${focus.chosen.right ? "¿Por qué es correcta?" : "¿Por qué no es correcta?"}`.slice(0, MAX_MESSAGE_CHARS) : "¿Por qué es esa la respuesta?",
    },
    { mode: "guiar", label: "Guíame hasta la respuesta", text: "No me des la respuesta: guíame para llegar a ella." },
    { mode: "feynman", label: "Lo explico con mis palabras", text: "" },
  ];
}

const isPending = (m: ApiTutorMessage | undefined) => m?.status === "pendiente" || m?.status === "en_curso";
const post = (url: string, body?: unknown) => ({ url, init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) } });

function Waiting() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className={`${cardBox} flex flex-col gap-2 p-5 sm:p-6`}>
      <p className="animate-shimmer text-lg font-bold">Buscando en tu material…</p>
      <p className={`text-sm ${muted}`}>
        {s < 20 ? "La respuesta aparecerá aquí." : "La IA puede tardar unos minutos. Si sales, la respuesta te esperará en esta conversación."}
      </p>
    </div>
  );
}

export function TutorChat({ courseId, canAsk, focus: initialFocus, initialThread, draft = "" }: { courseId: string; draft?: string; canAsk: boolean; focus: FocusItem | null; initialThread: string | null }) {
  const [threadId, setThreadId] = useState(initialThread);
  const [focus, setFocus] = useState(initialFocus);
  const [messages, setMessages] = useState<ApiTutorMessage[]>([]);
  const [threads, setThreads] = useState<ApiTutorSummary[]>([]);
  const [loading, setLoading] = useState(initialThread !== null);
  const [mode, setMode] = useState<TutorMode>("explicar");
  const [text, setText] = useState(draft);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [pollProblem, setPollProblem] = useState<"red" | "auth" | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastRef = useRef<HTMLLIElement>(null);
  /** Conversación visible ahora: una respuesta de red que llega tarde no debe pisar otra. */
  const visible = useRef(initialThread);

  const last = messages[messages.length - 1];
  const waiting = isPending(last);

  const loadThreads = useCallback(() => {
    api<{ threads: ApiTutorSummary[] }>(`/api/courses/${courseId}/tutor`).then((r) => setThreads(r.threads)).catch(() => undefined);
  }, [courseId]);

  const load = useCallback(async (id: string) => {
    const t = await api<ApiTutorThread>(`/api/tutor/${id}`);
    if (visible.current === id) {
      setMessages(t.messages);
      // La opción elegida solo se conoce al llegar desde la pregunta: se conserva si es la misma.
      setFocus((f) => (f && f.id === t.item?.id ? f : t.item && { ...t.item, chosen: null }));
    }
    return t;
  }, []);

  /** Cambia de conversación (null = nueva) y lo refleja en la URL para poder recargar. */
  const show = useCallback((id: string | null) => {
    visible.current = id;
    setThreadId(id);
    setConfirmDelete(false);
    window.history.replaceState(null, "", id ? `?hilo=${id}` : window.location.pathname);
  }, []);

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  /** Trae la conversación visible. Si mientras tanto se abrió otra, no toca nada. */
  const fetchVisible = useCallback(
    async (id: string) => {
      const mine = () => visible.current === id;
      try {
        const t = await load(id);
        if (mine()) {
          setMode(t.messages[t.messages.length - 1]?.mode ?? "explicar");
          setLoadFailed(false);
          setLoading(false);
        }
      } catch (e) {
        if (!mine()) return;
        setLoading(false);
        if (e instanceof ApiError && e.status === 404) {
          show(null);
          setError("Esa conversación ya no existe.");
        } else {
          setLoadFailed(true);
        }
      }
    },
    [load, show],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (initialThread) void fetchVisible(initialThread);
  }, [initialThread, fetchVisible]);

  // Mientras el tutor responde se vuelve a pedir la conversación; un corte de red no detiene la espera.
  useEffect(() => {
    if (!waiting || !threadId) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let wait = 2500;
    const tick = async () => {
      try {
        await load(threadId);
        wait = 2500;
        if (!stop) setPollProblem(null);
      } catch (e) {
        if (stop) return;
        if (e instanceof ApiError && e.status === 404) {
          show(null);
          setMessages([]);
          setError("Esa conversación ya no existe.");
          loadThreads();
          return;
        }
        if (e instanceof ApiError && e.status === 401) {
          setPollProblem("auth");
          return;
        }
        setPollProblem("red");
        wait = Math.min(30_000, wait * 2);
      }
      if (!stop) timer = setTimeout(tick, wait);
    };
    timer = setTimeout(tick, 2500);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [waiting, threadId, load, loadThreads, show]);

  const lastId = last?.id;
  useEffect(() => {
    // Con la respuesta lista se va a su comienzo, para leerla desde arriba; mientras se espera, al final.
    if (lastId) lastRef.current?.scrollIntoView({ block: waiting ? "end" : "start" });
  }, [lastId, waiting]);

  async function send(sendMode: TutorMode, value: string) {
    const clean = value.trim();
    if (!canAsk || !clean || sending || waiting || loading) return;
    setSending(true);
    setError("");
    try {
      const { url, init } = post(`/api/courses/${courseId}/tutor`, {
        mode: sendMode,
        text: clean,
        ...(threadId ? { thread_id: threadId } : focus ? { item_id: focus.id } : {}),
      });
      const r = await api<{ thread_id: string; message_id: string }>(url, init);
      const now = new Date().toISOString();
      const base = { mode: sendMode, error_code: null, card_saved: false, created_at: now, reply: null };
      // Se pinta al momento; el sondeo trae después los mensajes reales.
      setMessages((m) => [
        ...m,
        { ...base, id: `local-${r.message_id}`, role: "estudiante", text: clean, status: "hecho" },
        { ...base, id: r.message_id, role: "tutor", text: null, status: "pendiente" },
      ]);
      setMode(sendMode);
      setText("");
      if (!threadId) {
        show(r.thread_id);
        loadThreads();
      }
    } catch (e) {
      if (e instanceof ApiError && e.status > 0) {
        setError(e.message);
      } else {
        // Pudo llegar al servidor antes del corte: se comprueba para no gastar otra petición.
        setError("Se cortó la conexión. Antes de reenviar, mira si tu mensaje ya aparece en la conversación o en la lista.");
        loadThreads();
      }
      if (threadId) void load(threadId).catch(() => undefined);
    } finally {
      setSending(false);
    }
  }

  async function retry(id: string) {
    if (!threadId || retrying) return;
    setRetrying(true);
    setError("");
    try {
      const { url, init } = post(`/api/tutor/messages/${id}/retry`);
      await api(url, init);
      setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, status: "pendiente", error_code: null } : m)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo reintentar.");
      void load(threadId).catch(() => undefined);
    } finally {
      setRetrying(false);
    }
  }

  function open(id: string | null) {
    show(id);
    setMessages([]);
    setFocus(null);
    setError("");
    setLoadFailed(false);
    setPollProblem(null);
    setLoading(id !== null);
    if (id) void fetchVisible(id);
    else inputRef.current?.focus();
  }

  async function remove() {
    if (!threadId || sending) return;
    try {
      const res = await fetch(`/api/tutor/${threadId}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw new Error();
      open(null);
      loadThreads();
    } catch {
      setError("No se pudo borrar la conversación. Inténtalo de nuevo.");
    }
  }

  // Next guarda esta pantalla y la reutiliza: al volver desde el mismo subrayado hay que empezar de nuevo.
  const reopen = useRef(() => {});
  useEffect(() => {
    reopen.current = () => {
      if (!draft || !new URLSearchParams(window.location.search).has("subrayado")) return;
      if (visible.current) open(null);
      setText((t) => t || draft);
    };
  });
  useEffect(() => reopen.current(), []);

  /** Prepara un mensaje sin enviarlo: cada envío gasta una petición a la IA. */
  function prepare(m: TutorMode, value: string) {
    setMode(m);
    setText(value);
    inputRef.current?.focus();
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(mode, text);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    // Con teclado físico Enter envía, como en cualquier chat. En el celular y al explicar un tema, salta de línea.
    const quick = mode !== "feynman" && !e.shiftKey && !e.altKey && window.matchMedia("(pointer: fine)").matches;
    if (quick || e.ctrlKey || e.metaKey) {
      e.preventDefault();
      void send(mode, text);
    }
  };

  const current = MODES.find((m) => m.mode === mode)!;
  const followups = !waiting && last?.status === "hecho" ? (last.reply?.followups ?? []) : [];

  return (
    <div className="flex flex-col gap-5">
      {(threads.length > 0 || threadId) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <label className="flex max-w-full min-w-0 items-center gap-3 font-semibold">
            Conversación
            <select
              value={threadId ?? ""}
              disabled={sending}
              onChange={(e) => open(e.target.value || null)}
              className={`${field} w-auto max-w-72 min-w-0 truncate`}
            >
              <option value="">Nueva</option>
              {threadId && !threads.some((t) => t.id === threadId) && <option value={threadId}>Actual</option>}
              {threads.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </label>
          {threadId && !confirmDelete && (
            <button type="button" className={`${linkBtn} py-1 text-sm`} onClick={() => setConfirmDelete(true)}>Borrar conversación</button>
          )}
          {threadId && confirmDelete && (
            <span role="group" aria-label="Confirmar borrado" className="flex items-center gap-3">
              ¿Borrarla para siempre?
              <button type="button" className="rounded-sm py-1 font-semibold text-red-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-red-300" onClick={() => void remove()}>Sí, borrar</button>
              <button type="button" className={`${linkBtn} py-1 text-sm`} onClick={() => setConfirmDelete(false)}>No</button>
            </span>
          )}
        </div>
      )}

      {focus && (
        <div className={`${cardBox} px-5 py-4`}>
          <p className={`text-sm ${muted}`}>Sobre esta {focus.type === "flashcard" ? "tarjeta" : "pregunta"}</p>
          <p className="mt-1 font-serif text-lg font-semibold"><MathText text={focus.front} /></p>
          {focus.chosen && <p className="mt-1">Elegiste: <MathText text={focus.chosen.text} /></p>}
        </div>
      )}

      {loading ? (
        <ListSkeleton label="Cargando la conversación…" rows={2} />
      ) : loadFailed && threadId ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert">No se pudo cargar la conversación.</p>
          <button type="button" className={btnSecondary} onClick={() => open(threadId)}>Volver a intentar</button>
        </div>
      ) : messages.length === 0 ? (
        <div className="flex flex-col gap-5">
          <p className={`max-w-prose text-lg ${muted}`}>Pregunta sobre este curso. El tutor responde solo con tu material, te da la página y te avisa si algo no está.</p>
          <div className="flex flex-wrap gap-2">
            {starters(focus).map((s) => (
              <button key={s.label} type="button" className={`${btnSecondary} text-left`} onClick={() => prepare(s.mode, s.text)}>{s.label}</button>
            ))}
          </div>
        </div>
      ) : (
        <ol className="flex flex-col gap-4">
          {messages.map((m, i) => (
            <li key={m.id} ref={i === messages.length - 1 ? lastRef : undefined} className="scroll-mt-24 scroll-mb-64">
              <p className="sr-only">{m.role === "estudiante" ? "Tú" : "Tutor"}</p>
              {m.role === "estudiante" ? (
                <p className="ml-auto w-fit max-w-[85%] whitespace-pre-line break-words rounded-2xl rounded-br-sm bg-noche px-4 py-3 text-white dark:bg-blue-900">{m.text}</p>
              ) : isPending(m) ? (
                <Waiting />
              ) : m.status === "error" ? (
                <div className="flex flex-col items-start gap-3 rounded-xl border border-red-300 bg-surface p-5 dark:border-red-800">
                  <p role="alert">{tutorErrorMessage(m.error_code)}</p>
                  {i === messages.length - 1 && <button type="button" className={btnSecondary} disabled={retrying || !canAsk} onClick={() => void retry(m.id)}>{retrying ? "Reintentando…" : "Reintentar"}</button>}
                </div>
              ) : (
                m.reply && <Reply message={m} reply={m.reply} courseId={courseId} />
              )}
            </li>
          ))}
        </ol>
      )}

      <p role="status" className="sr-only">{waiting ? "El tutor está respondiendo." : last?.role === "tutor" && last.status === "hecho" ? "El tutor respondió." : ""}</p>
      {waiting && pollProblem === "red" && <p role="status" className="text-sm text-amber-800 dark:text-amber-300">Sin conexión con el servidor. Seguimos intentándolo.</p>}
      {waiting && pollProblem === "auth" && <p role="alert" className="text-sm text-red-800 dark:text-red-300">Tu sesión caducó. Inicia sesión de nuevo; la respuesta te esperará en esta conversación.</p>}

      {!waiting && !loading && last?.mode === "guiar" && last.reply && last.reply.blocks.length > 0 && canAsk && (
        <button type="button" className={`${btnSecondary} self-start`} disabled={sending} onClick={() => void send("explicar", "Muéstrame la respuesta y explícamela.")}>
          Muéstrame la respuesta
        </button>
      )}
      {followups.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className={`text-sm ${muted}`}>Para seguir</p>
          <div className="flex flex-wrap gap-2">
            {followups.map((q) => (
              <button key={q} type="button" className={`${btnSecondary} text-left text-sm`} onClick={() => prepare(mode === "feynman" ? "explicar" : mode, q)}><MathText text={q} /></button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={onSubmit} className="sticky bottom-(--barra) z-10 -mx-4 flex flex-col gap-2 border-t border-zinc-300 bg-background px-4 pt-3 pb-3 sm:mx-0 sm:px-0 dark:border-zinc-700">
        <fieldset>
          <legend className="sr-only">Cómo quieres que te ayude</legend>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-200 p-1 dark:bg-zinc-800">
            {MODES.map((m) => (
              <label key={m.mode} className="flex cursor-pointer items-center justify-center min-h-10 rounded-[0.625rem] px-1 py-1.5 text-[0.95rem] sm:text-base text-center font-semibold transition-colors has-[:checked]:bg-surface has-[:checked]:text-blue-700 has-[:checked]:shadow-sm dark:has-[:checked]:bg-blue-400 dark:has-[:checked]:text-zinc-950 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue-500">
                <input type="radio" name="modo" className="sr-only" checked={mode === m.mode} onChange={() => setMode(m.mode)} />
                {m.label}
              </label>
            ))}
          </div>
        </fieldset>
        <p id="modo-ayuda" className={messages.length > 0 ? "sr-only" : `text-sm ${muted}`}>{current.hint}</p>
        <div className="flex items-end gap-2">
        <textarea
          ref={inputRef}
          aria-label="Tu mensaje para el tutor"
          aria-describedby="modo-ayuda"
          rows={mode === "feynman" ? 3 : 1}
          maxLength={MAX_MESSAGE_CHARS}
          placeholder={current.placeholder}
          className={`${field} field-sizing-content max-h-[35svh] min-h-12 flex-1 resize-none px-4 py-2.5 text-lg`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
        />
          <button
            type="submit"
            aria-label={sending ? "Enviando" : waiting ? "El tutor está respondiendo" : "Enviar"}
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-blue-700 text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 active:translate-y-px disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-600 dark:bg-blue-400 dark:text-zinc-950 dark:hover:bg-blue-300 dark:disabled:bg-zinc-700 dark:disabled:text-zinc-300"
            disabled={!canAsk || sending || waiting || loading || loadFailed || !text.trim()}
          >
            <Icon name="enviar" />
          </button>
        </div>
        {error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>}
        {(!canAsk || messages.length === 0) && <p className={`text-sm ${muted}`}>{canAsk ? <>Cada mensaje usa una petición a la IA.<span className="hidden pointer-fine:inline"> {mode === "feynman" ? "Ctrl + Enter envía." : "Enter envía y Mayús + Enter salta de línea."}</span></> : "Sube material a este curso para volver a preguntar."}</p>}
      </form>
    </div>
  );
}
