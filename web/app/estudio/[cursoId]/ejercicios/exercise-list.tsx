"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PracticeGenerator } from "@/components/practice/practice-generator";
import { usePractice } from "@/components/practice/use-practice";
import { btnSecondary, EmptyState, field, ListSkeleton } from "@/components/study-ui";
import { apiJson, setHidden, type ApiItem, type ApiPractice } from "@/lib/generation/client";
import { ErrorNotebook } from "./error-notebook";
import { ExerciseCard } from "./exercise-card";

type Page = { items: ApiItem[]; next: string | null };

const tabCls = "-mb-px border-b-2 border-transparent px-1 py-2.5 font-semibold text-zinc-600 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-blue-500 aria-[current=page]:border-franja aria-[current=page]:text-foreground dark:text-zinc-300";

/** Ejercicios nuevos y cuaderno de errores (?ver=errores). */
export function Exercises({ cursoId }: { cursoId: string }) {
  const query = useSearchParams();
  const errorsView = query.get("ver") === "errores";
  const topic = query.get("tema") ?? "";
  const asked = /^[0-9a-f-]{36}$/i.test(topic) ? topic : "";
  const { practice, reload } = usePractice(cursoId);
  const base = `/estudio/${cursoId}/ejercicios`;
  const due = practice?.errors.due ?? 0;
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Tipo de práctica" className="flex gap-6 border-b border-zinc-300 dark:border-zinc-700">
        <Link href={base} aria-current={errorsView ? undefined : "page"} className={tabCls}>Practicar</Link>
        <Link href={`${base}?ver=errores`} aria-current={errorsView ? "page" : undefined} className={tabCls}>
          Mis errores{due > 0 && ` (${due})`}
        </Link>
      </nav>
      {errorsView ? <ErrorNotebook cursoId={cursoId} onChange={() => void reload()} /> : <ExerciseList key={asked} asked={asked} cursoId={cursoId} practice={practice} onAnswered={() => void reload()} />}
    </div>
  );
}

function ExerciseList({ cursoId, asked, practice, onAnswered }: { cursoId: string; asked: string; practice: ApiPractice | null; onAnswered: () => void }) {
  // ?tema= llega desde el camino al examen: abre ya con sus ejercicios.
  const [topic, setTopic] = useState(asked);
  const [items, setItems] = useState<ApiItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async (after?: string) => {
      try {
        const q = new URLSearchParams({ type: "practice", limit: "20", ...(topic ? { topic_id: topic } : {}), ...(after ? { after } : {}) });
        const page = await apiJson<Page>(`/api/courses/${cursoId}/items?${q}`);
        setItems((cur) => (after && cur ? [...cur, ...page.items] : page.items));
        setNext(page.next);
        setError("");
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo cargar.");
      }
    },
    [cursoId, topic],
  );

  useEffect(() => {
    // Carga inicial y al cambiar de tema: el setState ocurre tras el fetch, no de forma síncrona.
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

  const some = !!items?.some((e) => !e.blocked);
  const generator = <PracticeGenerator cursoId={cursoId} kind="exercises" label={some ? "Generar más ejercicios" : "Generar ejercicios"} quiet={some} practice={practice} onDone={() => { onAnswered(); void load(); }} />;
  const topics = practice?.topics ?? [];
  const filter = topics.length > 1 && (
    <label className="flex max-w-full items-center gap-3">
      Ver
      <select value={topic} onChange={(e) => setTopic(e.target.value)} className={`${field} w-auto min-w-0 max-w-full`}>
        <option value="">Todos los temas</option>
        {topics.map((t) => <option key={t.id} value={t.id}>{t.name}{t.strength !== null && t.strength < 0.7 && " (tema flojo)"}</option>)}
      </select>
    </label>
  );

  if (error && !items) return <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>;
  if (!items) return <ListSkeleton label="Cargando ejercicios…" />;
  const visible = items.filter((e) => !e.blocked);

  return (
    <div className="flex flex-col gap-6">
      {visible.length === 0 && topic ? (
        <>
          {generator}
          {filter}
          <p>Aún no tienes ejercicios de este tema. Elígelo en «Opciones» y genera algunos.</p>
        </>
      ) : visible.length === 0 ? (
        <EmptyState title="Aún no hay ejercicios" action={generator}>
          Genera ejercicios con tu material; cada uno trae su solución paso a paso y la página de donde sale.
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-col gap-4">
            {filter}
            {generator}
          </div>
          <ol className="flex flex-col gap-4">
            {visible.map((e, i) => (
              <ExerciseCard key={e.id} item={e} courseId={cursoId} onAnswered={onAnswered} number={i + 1} onHide={() => void hide(e.id)} />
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
