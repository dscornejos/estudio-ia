"use client";

import { Fragment, useState, type FormEvent } from "react";
import { Notice } from "@/components/form";
import { api } from "./api";

type Part = { text: string; hit: boolean };
type Result = { chunk_id: string; upload_id: string; file_name: string; page_start: number; page_end: number; snippet: string; snippet_parts: Part[] };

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
          <label htmlFor="q" className="font-medium">Buscar en el material</label>
          <input
            id="q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "q-error" : undefined}
            className="rounded-md border border-zinc-400 bg-transparent px-3 py-2 focus:outline-2 focus:outline-offset-2 focus:outline-blue-600 aria-[invalid=true]:border-red-700"
          />
        </div>
        <button type="submit" disabled={pending} className="rounded-md bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800 focus:outline-2 focus:outline-offset-2 focus:outline-blue-600 disabled:opacity-60">
          {pending ? "Buscando…" : "Buscar"}
        </button>
      </form>
      <div role="alert" id="q-error">{error && <Notice>{error}</Notice>}</div>
      <div role="status" aria-live="polite">
        {results && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {results.length === 0 ? `Sin resultados para «${asked}». Prueba con otras palabras.` : `${results.length} resultado${results.length === 1 ? "" : "s"} para «${asked}».`}
          </p>
        )}
      </div>
      {results && results.length > 0 && (
        <ul className="flex flex-col gap-2">
          {results.map((r) => (
            <li key={r.chunk_id} className="rounded-md border border-zinc-300 p-3 dark:border-zinc-700">
              <p className="text-sm font-medium">
                <a href={`/materias/${courseId}/archivos/${r.upload_id}?page=${r.page_start}`} className="underline focus:outline-2 focus:outline-offset-2 focus:outline-blue-600">
                  {r.file_name}
                </a>{" "}
                · {r.page_start === r.page_end ? `página ${r.page_start}` : `páginas ${r.page_start}-${r.page_end}`}
              </p>
              <p className="mt-1"><Highlighted parts={r.snippet_parts} /></p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
