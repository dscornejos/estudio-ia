"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { MathText } from "@/components/math-text";
import { btnPrimary, btnSecondary, card, field, muted } from "@/components/styles";
import { cleanTags, MAX_BACK, MAX_FRONT } from "@/lib/study/deck/text";

export type Topic = { id: string; name: string };
export type CardDraft = { front: string; back: string; topic_id: string | null; tags: string[] };

/** Formulario de una tarjeta, nueva o existente. onSave lanza con el mensaje para mostrar. */
export function CardForm({ initial, topics, title, saveLabel, onSave, onClose, children }: {
  initial: CardDraft;
  topics: Topic[];
  title: string;
  saveLabel: string;
  onSave: (draft: CardDraft) => Promise<string | void>;
  onClose: () => void;
  /** Otras acciones sobre la tarjeta, al pie. */
  children?: ReactNode;
}) {
  const [front, setFront] = useState(initial.front);
  const [back, setBack] = useState(initial.back);
  const [topic, setTopic] = useState(initial.topic_id ?? "");
  const [tags, setTags] = useState(initial.tags.join(", "));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const frontRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => frontRef.current?.focus(), []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!front.trim() || !back.trim()) {
      setError("Escribe el anverso y el reverso.");
      return;
    }
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const message = await onSave({ front, back, topic_id: topic || null, tags: cleanTags(tags.split(",")) });
      if (message) {
        // Alta seguida: se limpia el texto y se conservan tema y etiquetas.
        setNote(message);
        setFront("");
        setBack("");
        frontRef.current?.focus();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }

  const preview = /\$|\\\(|\\\[/.test(front + back);
  return (
    <form onSubmit={submit} aria-label={title} className={`${card} flex flex-col gap-3 p-4 sm:p-5`}>
      <h3 className="text-lg font-bold">{title}</h3>
      <label className="flex flex-col gap-1 font-medium">
        Anverso (pregunta)
        <textarea ref={frontRef} className={`${field} font-serif font-normal`} rows={3} maxLength={MAX_FRONT} value={front} onChange={(e) => setFront(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 font-medium">
        Reverso (respuesta)
        <textarea className={`${field} font-serif font-normal`} rows={4} maxLength={MAX_BACK} value={back} onChange={(e) => setBack(e.target.value)} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 font-medium">
          Tema
          <select className={`${field} font-normal`} value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">Sin tema</option>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 font-medium">
          Etiquetas, separadas por comas
          <input className={`${field} font-normal`} value={tags} onChange={(e) => setTags(e.target.value)} />
        </label>
      </div>
      {preview && (
        <div className="whitespace-pre-line break-words rounded-lg border border-dashed border-zinc-300 p-3 font-serif dark:border-zinc-600">
          <p className={`font-sans text-sm ${muted}`}>Vista previa de las fórmulas</p>
          <p><MathText text={front} /></p>
          <p className="font-semibold"><MathText text={back} /></p>
        </div>
      )}
      <p role="alert" className="text-sm text-red-700 empty:hidden dark:text-red-400">{error}</p>
      <p role="status" className={`text-sm empty:hidden ${muted}`}>{note}</p>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={btnPrimary} disabled={busy}>{busy ? "Guardando…" : saveLabel}</button>
        <button type="button" className={btnSecondary} onClick={onClose} disabled={busy}>Cerrar</button>
        {children}
      </div>
    </form>
  );
}
