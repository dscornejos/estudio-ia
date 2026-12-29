"use client";

import Link from "next/link";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { btnPrimary, btnSecondary, card, linkBtn, muted } from "@/components/study-ui";
import { postJson } from "@/lib/generation/client";
import type { TechniqueItem, TechniqueTopic } from "@/lib/study/technique-material";
import type { TechniqueId } from "@/lib/study/techniques";

/** Lo que recibe la pantalla de cada técnica. topicId: tema elegido, o null si es todo el curso. */
export type TechniqueProps = { courseId: string; topicId: string | null; topics: TechniqueTopic[]; items: TechniqueItem[] };

export type ItemResult = { item_id: string; score: number };

/** Mide el tiempo desde begin() y registra la sesión al terminar. */
export function useTechniqueSession(technique: TechniqueId, courseId: string, topicId: string | null) {
  const started = useRef<number | null>(null);
  const [failed, setFailed] = useState<object | null>(null);
  const send = useCallback(
    async (body: object) => {
      setFailed(null);
      try {
        await postJson(`/api/courses/${courseId}/techniques`, body);
      } catch {
        setFailed(body);
      }
    },
    [courseId],
  );
  const begin = useCallback(() => {
    started.current = Date.now();
  }, []);
  /** Una sola vez por begin(): repetir la llamada no duplica la sesión. score por defecto: el promedio. */
  const finish = useCallback(
    (r: { results: ItemResult[]; items?: number; score?: number | null; topicId?: string | null }) => {
      if (started.current === null) return;
      const duration_s = Math.round((Date.now() - started.current) / 1000);
      started.current = null;
      const mean = r.results.length ? r.results.reduce((n, x) => n + x.score, 0) / r.results.length : null;
      void send({
        technique,
        topic_id: r.topicId === undefined ? topicId : r.topicId,
        score: r.score === undefined ? mean : r.score,
        items: r.items ?? r.results.length,
        duration_s,
        results: r.results.slice(0, 200),
      });
    },
    [send, technique, topicId],
  );
  return { begin, finish, failed: failed !== null, retry: () => (failed ? void send(failed) : undefined) };
}

/** Estable a propósito: una función nueva en cada render volvería a robar el foco. */
export const focusOnMount = (el: HTMLElement | null) => el?.focus();

/** Cierre común: resultado, qué hacer con él y volver. */
export function SessionEnd({ title, children, courseId, failed, onRetry, onAgain, again = "Hacer otra" }: {
  title: string;
  children?: ReactNode;
  courseId: string;
  failed: boolean;
  onRetry: () => void;
  onAgain?: () => void;
  again?: string;
}) {
  return (
    <section aria-labelledby="fin" className={`${card} flex animate-fade-up flex-col gap-4 p-5 sm:p-7`}>
      {/* El foco pasa al resultado: quien usa lector de pantalla se entera de que terminó. */}
      <h3 id="fin" tabIndex={-1} ref={focusOnMount} className="text-2xl font-bold focus:outline-none">{title}</h3>
      {children}
      {failed && (
        <p role="alert" className="text-red-800 dark:text-red-300">
          No pudimos guardar esta sesión. <button type="button" className={linkBtn} onClick={onRetry}>Reintentar</button>
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {onAgain && <button type="button" className={btnPrimary} onClick={onAgain}>{again}</button>}
        <Link href={`/estudio/${courseId}/tecnicas`} className={btnSecondary}>Ver otras técnicas</Link>
      </div>
    </section>
  );
}

/** Avance de la sesión: "3 de 10" con barra. */
export function StepCount({ at, total, what = "Pregunta" }: { at: number; total: number; what?: string }) {
  return <p className={`text-sm font-semibold tabular-nums ${muted}`}>{what} {at} de {total}</p>;
}
