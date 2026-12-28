"use client";

import { useCallback, useEffect, useState } from "react";
import { GenerateButton } from "@/components/generation/generate-button";
import { btnSecondary, EmptyState, ListSkeleton } from "@/components/study-ui";
import { apiJson, setHidden, type ApiItem } from "@/lib/generation/client";
import { ExerciseCard } from "./exercise-card";

type Page = { items: ApiItem[]; next: string | null };

export function ExerciseList({ cursoId }: { cursoId: string }) {
  const [items, setItems] = useState<ApiItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async (after?: string) => {
      try {
        const q = new URLSearchParams({ type: "practice", limit: "20", ...(after ? { after } : {}) });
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

  async function hide(id: string) {
    try {
      await setHidden(id, true);
      setItems((cur) => cur?.map((e) => (e.id === id ? { ...e, blocked: true } : e)) ?? null);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo ocultar.");
    }
  }

  const generator = (
    <GenerateButton endpoint={`/api/courses/${cursoId}/exercises`} label="Generar ejercicios" what="tus ejercicios" resume={{ courseId: cursoId, kind: "exercises" }} counts={[5, 10, 20]} onDone={() => void load()} />
  );

  if (error && !items) return <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>;
  if (!items) return <ListSkeleton label="Cargando ejercicios…" />;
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
              <ExerciseCard key={e.id} courseId={cursoId} item={e} number={i + 1} onHide={() => void hide(e.id)} />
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
