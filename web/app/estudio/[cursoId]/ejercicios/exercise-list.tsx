"use client";

import { useCallback, useEffect, useState } from "react";
import { GenerateButton } from "@/components/generation/generate-button";
import { SourceNote } from "@/components/generation/source-note";
import { MathText } from "@/components/math-text";
import { btnSecondary, EmptyState } from "@/components/study-ui";
import { apiJson, type ApiItem } from "@/lib/generation/client";

type Page = { items: ApiItem[]; next: string | null };

export function ExerciseList({ cursoId }: { cursoId: string }) {
  const [items, setItems] = useState<ApiItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async (after?: string) => {
      try {
        const q = new URLSearchParams({ type: "exercise", limit: "20", ...(after ? { after } : {}) });
        const page = await apiJson<Page>(`/api/courses/${cursoId}/items?${q}`);
        setItems((cur) => (after && cur ? [...cur, ...page.items] : page.items));
        setNext(page.next);
        setError("");
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo cargar.");
      }
    },
    [cursoId],
  );

  useEffect(() => {
    // Carga inicial al montar: el setState ocurre tras el fetch, no de forma síncrona.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const generator = (
    <GenerateButton endpoint={`/api/courses/${cursoId}/exercises`} label="Generar 5 ejercicios" what="tus ejercicios" body={{ count: 5 }} onDone={() => void load()} />
  );

  if (error && !items) return <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>;
  if (!items) return <p role="status">Cargando ejercicios…</p>;
  const visible = items.filter((e) => !e.blocked);

  return (
    <div className="flex flex-col gap-4">
      {visible.length === 0 ? (
        <EmptyState title="Aún no hay ejercicios" action={generator}>
          Genera ejercicios con tu material; cada uno trae su solución paso a paso y la página de donde sale.
        </EmptyState>
      ) : (
        <>
          {generator}
          <ol className="flex flex-col gap-4">
            {visible.map((e, i) => (
              <li key={e.id} className="flex flex-col gap-3 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
                <h3 className="font-semibold">Ejercicio {i + 1}</h3>
                <p className="whitespace-pre-line"><MathText text={e.front} /></p>
                <details className="rounded-md border border-zinc-300 p-3 dark:border-zinc-700">
                  <summary className="cursor-pointer font-medium">Solución paso a paso</summary>
                  {e.solution_steps.length > 0 && (
                    <ol className="mt-2 list-decimal pl-6">
                      {e.solution_steps.map((s, si) => <li key={si}><MathText text={s} /></li>)}
                    </ol>
                  )}
                  {e.back && <p className="mt-2 font-medium">Respuesta: <MathText text={e.back} /></p>}
                </details>
                <SourceNote source={e.source} />
              </li>
            ))}
          </ol>
          {next && (
            <button
              type="button"
              className={`${btnSecondary} self-start`}
              disabled={loadingMore}
              onClick={async () => {
                setLoadingMore(true);
                await load(next);
                setLoadingMore(false);
              }}
            >
              {loadingMore ? "Cargando…" : "Ver más ejercicios"}
            </button>
          )}
          {error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>}
        </>
      )}
    </div>
  );
}
