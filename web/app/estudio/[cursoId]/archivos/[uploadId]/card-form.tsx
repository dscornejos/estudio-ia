"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/components/material/api";
import { btnPrimary, btnSecondary, field, muted } from "@/components/styles";
import { clozeCard, readable, suggestQuestion } from "@/lib/reader/anchor";
import { MAX_CARD_SIDE, type Highlight } from "@/lib/reader/types";

type Kind = "pregunta" | "hueco";

/** Flashcard escrita por el estudiante desde un subrayado. No usa la IA. */
export function CardForm({ highlight, onSaved, onCancel }: { highlight: Highlight; onSaved: (itemId: string) => void; onCancel: () => void }) {
  const quote = readable(highlight.quote);
  const [kind, setKind] = useState<Kind>("pregunta");
  const [front, setFront] = useState(() => suggestQuestion(highlight.quote));
  const [back, setBack] = useState(quote);
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault();
    const card = kind === "hueco" ? clozeCard(highlight.quote, hidden) : { front: front.trim(), back: back.trim() };
    if (kind === "hueco" && hidden.size === 0) return setError("Toca al menos una palabra para ocultarla.");
    if (!card.front || !card.back) return setError("Escribe la pregunta y la respuesta.");
    setBusy(true);
    setError("");
    try {
      const r = await api<{ item_id: string }>(`/api/highlights/${highlight.id}/card`, { method: "POST", body: JSON.stringify(card) });
      onSaved(r.item_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la flashcard.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-3">
      <fieldset>
        <legend className="sr-only">Tipo de flashcard</legend>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-200 p-1 dark:bg-zinc-800">
          {([["pregunta", "Pregunta y respuesta"], ["hueco", "Completar la frase"]] as const).map(([k, label]) => (
            <label key={k} className="flex min-h-10 cursor-pointer items-center justify-center rounded-[0.625rem] px-1 py-1.5 text-center text-[0.95rem] font-semibold transition-colors has-[:checked]:bg-surface has-[:checked]:text-blue-700 has-[:checked]:shadow-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue-500 dark:has-[:checked]:bg-blue-400 dark:has-[:checked]:text-zinc-950">
              <input type="radio" name="tipo-tarjeta" className="sr-only" checked={kind === k} onChange={() => setKind(k)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {kind === "pregunta" ? (
        <>
          <label className="flex flex-col gap-1 font-semibold">
            Pregunta
            <textarea rows={2} autoFocus maxLength={MAX_CARD_SIDE} value={front} onChange={(e) => setFront(e.target.value)} className={`${field} font-serif font-normal`} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Respuesta
            <textarea rows={3} maxLength={MAX_CARD_SIDE} value={back} onChange={(e) => setBack(e.target.value)} className={`${field} field-sizing-content max-h-48 font-serif font-normal`} />
          </label>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <p id="hueco-ayuda" className={`text-sm ${muted}`}>Toca las palabras que quieres ocultar.</p>
          <div role="group" aria-labelledby="hueco-ayuda" className="flex flex-wrap gap-x-0.5 gap-y-1 font-serif text-lg">
            {quote.split(" ").map((w, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={hidden.has(i)}
                onClick={() => setHidden((s) => {
                  const next = new Set(s);
                  if (!next.delete(i)) next.add(i);
                  return next;
                })}
                className="min-h-9 rounded-md px-1 hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-blue-500 aria-pressed:bg-blue-700 aria-pressed:text-white dark:hover:bg-zinc-700 dark:aria-pressed:bg-blue-400 dark:aria-pressed:text-zinc-950"
              >
                {w}
              </button>
            ))}
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-800 dark:text-red-300">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={btnPrimary} disabled={busy}>{busy ? "Guardando…" : "Guardar flashcard"}</button>
        <button type="button" className={btnSecondary} disabled={busy} onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
