"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { GenerationProgress } from "@/components/generation/progress";
import { useGeneration } from "@/components/study/generation";
import { btnPrimary, btnSecondary, card, EmptyState, linkBtn, ListSkeleton, muted } from "@/components/study-ui";
import { useTechniqueSession, type TechniqueProps } from "@/components/techniques/session";
import { apiJson, type ApiSource } from "@/lib/generation/client";
import type { SheetBody } from "@/lib/study/core/sheet";
import type { TechniqueTopic } from "@/lib/study/technique-material";
import { techniqueHref } from "@/lib/study/techniques";
import { SheetStudy } from "./sheet-study";
import { SheetTest } from "./sheet-test";

type Sheet = { id: string; created_at: string; body: SheetBody; sources: ApiSource[] };

export function TopicSheet({ courseId, topicId, topics }: TechniqueProps) {
  const topic = topics.find((t) => t.id === topicId);
  return topic ? <SheetScreen courseId={courseId} topic={topic} /> : <PickTopic courseId={courseId} topics={topics} />;
}

/** Los flojos primero; los que no tienen datos, antes que los que ya dominas. */
const byWeakness = (a: TechniqueTopic, b: TechniqueTopic) => (a.strength ?? 0.7) - (b.strength ?? 0.7);

function PickTopic({ courseId, topics }: { courseId: string; topics: TechniqueTopic[] }) {
  if (topics.length === 0) {
    return (
      <EmptyState title="Aún no hay temas" action={<Link href={`/estudio/${courseId}/flashcards`} className={btnPrimary}>Crear flashcards</Link>}>
        Los temas aparecen al generar tus primeras flashcards o ejercicios.
      </EmptyState>
    );
  }
  return (
    <section aria-labelledby="elige" className="flex flex-col gap-3">
      <h3 id="elige" className="text-lg font-bold">Elige un tema</h3>
      <ul className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700`}>
        {topics.toSorted(byWeakness).map((t) => (
          <li key={t.id}>
            <Link href={techniqueHref(courseId, "ficha", t.id)} className="flex min-h-12 items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 sm:px-5 dark:hover:bg-zinc-800/60">
              <span className="font-serif text-lg font-semibold">{t.name}</span>
              <span className={`shrink-0 text-sm ${muted}`}>{t.strength === null ? "Sin practicar" : `${Math.round(t.strength * 100)}% de acierto`}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SheetScreen({ courseId, topic }: { courseId: string; topic: TechniqueTopic }) {
  const url = `/api/courses/${courseId}/sheets`;
  const [sheet, setSheet] = useState<Sheet | null | undefined>(undefined);
  const [loadError, setLoadError] = useState("");
  /** Copia de la ficha con la que empezó la prueba: si se rehace a mitad, la prueba no cambia. */
  const [testing, setTesting] = useState<{ n: number; sheet: Sheet } | null>(null);
  const [redo, setRedo] = useState(false);
  const session = useTechniqueSession("ficha", courseId, topic.id);

  const load = useCallback(
    () =>
      apiJson<{ sheet: Sheet | null; job_id: string | null }>(`${url}?topic_id=${topic.id}`)
        .then((r) => {
          setSheet(r.sheet);
          setLoadError("");
          return r.job_id;
        })
        .catch((e: unknown) => {
          setLoadError(e instanceof Error ? e.message : "No se pudo cargar la ficha.");
          return null;
        }),
    [url, topic.id],
  );
  const { job, running, error, start, follow } = useGeneration(() => {
    setRedo(false);
    void load();
  });
  useEffect(() => {
    let live = true;
    // Si ya se estaba creando (p. ej. tras recargar), se retoma su progreso.
    void load().then((id) => {
      if (id && live) follow(id);
    });
    return () => {
      live = false;
    };
  }, [load, follow]);

  const create = () => void start(url, { topic_id: topic.id });
  function test() {
    if (!sheet) return;
    session.begin();
    setTesting({ n: (testing?.n ?? 0) + 1, sheet });
  }

  if (sheet === undefined) {
    if (!loadError) return <ListSkeleton label="Cargando la ficha…" />;
    return (
      <p role="alert" className="text-red-800 dark:text-red-300">
        {loadError} <button type="button" className={linkBtn} onClick={() => void load().then((id) => id && follow(id))}>Reintentar</button>
      </p>
    );
  }

  const problem = (error || loadError) && !running && <p role="alert" className="text-red-800 dark:text-red-300">{error || loadError}</p>;
  const progress = running && <GenerationProgress progress={job?.progress ?? 0} what={`la ficha de ${topic.name}`} retrying={job?.status === "pendiente" && !!job.error_code} job={job} />;

  if (!sheet) {
    // Recién creada y aún descargándose: que no reaparezca el botón, que gastaría otra consulta.
    if (job?.status === "hecho") {
      return loadError ? <p role="alert" className="text-red-800 dark:text-red-300">{loadError} <button type="button" className={linkBtn} onClick={() => void load()}>Reintentar</button></p> : <ListSkeleton label="Cargando la ficha…" />;
    }
    return (
      <div className="flex flex-col gap-4">
        {progress || (
          <EmptyState title={`Aún no hay ficha de ${topic.name}`} action={<button type="button" className={btnPrimary} onClick={create}>Crear la ficha</button>}>
            Sale de las páginas de tu material que tratan el tema. Usa 1 consulta a la IA y queda guardada para siempre.
          </EmptyState>
        )}
        {problem}
      </div>
    );
  }
  if (testing) {
    return <SheetTest key={testing.n} body={testing.sheet.body} sources={testing.sheet.sources} courseId={courseId} session={session} onRestart={test} onExit={() => setTesting(null)} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className={btnPrimary} onClick={test}>Ponerme a prueba</button>
        <span className={`text-sm ${muted}`}>Léela una vez y luego responde con los apuntes tapados.</span>
      </div>
      {progress}
      {problem}
      <SheetStudy body={sheet.body} sources={sheet.sources} courseId={courseId} />
      {!running &&
        (redo ? (
          <div className="flex flex-wrap items-center gap-3">
            <p>Se crea una ficha nueva que reemplaza a esta. Usa 1 consulta a la IA.</p>
            <button type="button" className={btnSecondary} onClick={create}>Crear otra</button>
            <button type="button" className={btnSecondary} onClick={() => setRedo(false)}>Cancelar</button>
          </div>
        ) : (
          <button type="button" className={`${linkBtn} min-h-11 self-start text-sm`} onClick={() => setRedo(true)}>Rehacer la ficha</button>
        ))}
    </div>
  );
}
