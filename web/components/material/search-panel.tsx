"use client";

import Link from "next/link";
import { Fragment, useState, type FormEvent } from "react";
import { Notice } from "@/components/form";
import { btnSecondary, card, field, linkBtn, muted } from "@/components/styles";
import { api } from "./api";

type Part = { text: string; hit: boolean };
type Result = { chunk_id: string; upload_id: string; file_name: string; page_start: number; page_end: number; page: number; snippet: string; snippet_parts: Part[] };

function Highlighted({ parts }: { parts: Part[] }) {
  // Partes ya separadas por la API; se construyen nodos React, sin HTML crudo.
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>{p.hit ? <mark>{p.text}</mark> : p.text}</Fragment>
      ))}
    </>
  );
}

export function SearchPanel({ courseId }: { courseId: string }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [asked, setAsked] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const term = q.trim();
    if (!term) {
      setError("Escribe qué quieres buscar.");
      return;
    }
    setError(null);
    setPending(true);
    try {
      const r = await api<{ results: Result[] }>(`/api/courses/${courseId}/search?q=${encodeURIComponent(term)}`);
      setResults(r.results);
      setAsked(term);
    } catch (err) {
      setResults(null);
      setError(err instanceof Error ? err.message : "No pudimos buscar.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={onSubmit} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-1">
          <label htmlFor="q" className="sr-only">Buscar en el material</label>
          <input
            id="q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "q-error" : undefined}
            className={field}
          />
        </div>
        <button type="submit" disabled={pending} className={btnSecondary}>
          {pending ? "Buscando…" : "Buscar"}
        </button>
      </form>
      <div role="alert" id="q-error">{error && <Notice>{error}</Notice>}</div>
      <div role="status" aria-live="polite">
        {results && (
          <p className={muted}>
            {results.length === 0 ? `Sin resultados para «${asked}». Prueba con otras palabras.` : `${results.length} resultado${results.length === 1 ? "" : "s"} para «${asked}».`}
          </p>
        )}
      </div>
      {results && results.length > 0 && (
        <ul className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700`}>
          {results.map((r) => (
            <li key={r.chunk_id} className="p-4 sm:px-5">
              <p className="font-medium">
                <Link href={`/estudio/${courseId}/archivos/${r.upload_id}?page=${r.page}`} className={linkBtn}>
                  {r.file_name}
                </Link>, página {r.page}
              </p>
              <p className="mt-1.5 font-serif leading-relaxed"><Highlighted parts={r.snippet_parts} /></p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
