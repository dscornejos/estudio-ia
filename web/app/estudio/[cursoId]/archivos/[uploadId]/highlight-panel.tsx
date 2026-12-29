"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/components/material/api";
import { btnSecondary, field, linkBtn, muted } from "@/components/styles";
import { readable } from "@/lib/reader/anchor";
import { HIGHLIGHT_KINDS, KIND_LABEL, MAX_NOTE, type Highlight, type HighlightKind } from "@/lib/reader/types";
import { CardForm } from "./card-form";

export const SWATCH: Record<HighlightKind, string> = { importante: "sub sub-importante", dato: "sub sub-dato", duda: "sub sub-duda" };

/** Subrayado abierto: tipo, nota, flashcard, tutor y borrar. */
export function HighlightPanel({
  courseId,
  highlight: h,
  onChange,
  onLeave,
  onRemoved,
  onClose,
}: {
  courseId: string;
  highlight: Highlight;
  onChange: (h: Highlight) => void;
  /** El panel se cierra con la nota a medio escribir: quien lo abrió la guarda. */
  onLeave: (id: string, note: string) => void;
  onRemoved: (id: string) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState(h.note);
  const [view, setView] = useState<"base" | "tarjeta">("base");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const box = useRef<HTMLElement>(null);
  const router = useRouter();
  const dirty = note.trim() !== h.note;
  // Cambiar de página, abrir otro subrayado o salir de la pantalla no pierde lo escrito.
  const pending = useRef<{ note: string; leave: typeof onLeave } | null>(null);
  useEffect(() => {
    pending.current = dirty ? { note: note.trim(), leave: onLeave } : null;
  });
  useEffect(
    () => () => {
      pending.current?.leave(h.id, pending.current.note);
      pending.current = null;
    },
    [h.id],
  );

  useEffect(() => {
    box.current?.focus({ preventScroll: true });
  }, []);

  async function patch(body: { kind?: HighlightKind; note?: string }, done: string): Promise<boolean> {
    setError("");
    try {
      const r = await api<{ highlight: Highlight }>(`/api/highlights/${h.id}`, { method: "PATCH", body: JSON.stringify(body) });
      onChange(r.highlight);
      setStatus(done);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
      return false;
    }
  }
  const saveNote = () => patch({ note: note.trim() }, "Nota guardada.");
  async function close() {
    // Cerrar no pierde la nota a medio escribir.
    if (!dirty || (await saveNote())) onClose();
  }
  async function remove() {
    setError("");
    try {
      await api(`/api/highlights/${h.id}`, { method: "DELETE" });
      pending.current = null;
      onRemoved(h.id);
    } catch (e) {
      setConfirming(false);
      setError(e instanceof Error ? e.message : "No se pudo quitar.");
    }
  }

  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-label="Subrayado"
      onKeyDown={(e) => {
        if (e.key === "Escape") void close();
      }}
      className="flex flex-col gap-3 focus:outline-none"
    >
      <div className="flex items-start justify-between gap-4">
        <p className="line-clamp-2 font-serif text-base italic">{readable(h.quote)}</p>
        <button type="button" className={`${linkBtn} shrink-0 py-1`} onClick={() => void close()}>Cerrar</button>
      </div>
      {view === "tarjeta" ? (
        <CardForm
          highlight={h}
          onCancel={() => setView("base")}
          onSaved={(id) => {
            onChange({ ...h, card_item_id: id });
            setStatus("Flashcard guardada. Saldrá en tu próximo repaso.");
            setView("base");
            box.current?.focus({ preventScroll: true });
          }}
        />
      ) : (
        <>
          <fieldset className="grid grid-cols-[auto_auto_auto] gap-2 sm:flex sm:flex-wrap">
            <legend className="sr-only">Tipo de subrayado</legend>
            {HIGHLIGHT_KINDS.map((k) => (
              <label key={k} className="flex min-h-11 cursor-pointer items-center justify-center rounded-[0.625rem] border border-zinc-300 px-1 text-[0.9rem] whitespace-nowrap sm:px-3 sm:text-[0.95rem] has-[:checked]:border-blue-700 has-[:checked]:font-bold has-[:checked]:ring-1 has-[:checked]:ring-blue-700 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue-500 dark:border-zinc-600 dark:has-[:checked]:border-blue-300 dark:has-[:checked]:ring-blue-300">
                <input type="radio" name="tipo" className="sr-only" checked={h.kind === k} onChange={() => void patch({ kind: k }, "Tipo cambiado.")} />
                <span className={SWATCH[k]}>{KIND_LABEL[k]}</span>
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1 text-[0.95rem] font-semibold">
            Nota
            <textarea
              rows={1}
              maxLength={MAX_NOTE}
              value={note}
              placeholder="Escríbelo con tus palabras"
              onChange={(e) => {
                setNote(e.target.value);
                setStatus("");
              }}
              className={`${field} field-sizing-content max-h-40 text-base font-normal`}
            />
          </label>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 max-sm:[&_button]:px-3.5 sm:gap-x-4">
            {dirty && <button type="button" className={btnSecondary} onClick={() => void saveNote()}>Guardar nota</button>}
            <button type="button" className={btnSecondary} onClick={() => { setStatus(""); setView("tarjeta"); }}>{h.card_item_id ? "Crear otra flashcard" : "Crear flashcard"}</button>
            <button
              type="button"
              className={btnSecondary}
              onClick={async () => {
                // El mensaje del tutor incluye la nota: se guarda antes de ir.
                if (!dirty || (await saveNote())) router.push(`/estudio/${courseId}/tutor?subrayado=${h.id}`);
              }}
            >
              Preguntar al tutor
            </button>
            {confirming ? (
              <span role="group" aria-label="Confirmar" className="flex items-center gap-3 text-[0.95rem]">
                ¿Quitarlo{h.note ? " con su nota" : ""}?
                <button type="button" autoFocus className="rounded-sm py-2 font-semibold text-red-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-red-300" onClick={() => void remove()}>Sí, quitar</button>
                <button type="button" className={`${linkBtn} py-2`} onClick={() => setConfirming(false)}>No</button>
              </span>
            ) : (
              <button type="button" className={`${linkBtn} py-2 text-[0.95rem] max-sm:px-0!`} onClick={() => setConfirming(true)}>Quitar subrayado</button>
            )}
          </div>
        </>
      )}
      <p role="status" className={`text-sm empty:hidden ${muted}`}>{status}</p>
      {error && <p role="alert" className="text-sm text-red-800 dark:text-red-300">{error}</p>}
    </section>
  );
}
