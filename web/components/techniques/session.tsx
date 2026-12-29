"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { NightPanel } from "@/components/night-panel";
import { useFocusChrome } from "@/components/use-focus-chrome";
import { btnPrimary, btnSecondary, card, linkBtn, muted, ProgressBar } from "@/components/study-ui";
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

/** Cierre común: resultado (values enciende la aurora, de 0 a 1 por respuesta), qué hacer con él y volver. */
export function SessionEnd({ title, values = [], children, courseId, failed, onRetry, onAgain, again = "Hacer otra" }: {
  title: string;
  values?: number[];
  children?: ReactNode;
  courseId: string;
  failed: boolean;
  onRetry: () => void;
  onAgain?: () => void;
  again?: string;
}) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.result = "on";
    return () => void delete root.dataset.result;
  }, []);
  return (
    <section aria-labelledby="fin" className="flex animate-fade-up flex-col gap-5">
      {/* El foco pasa al resultado: quien usa lector de pantalla se entera de que terminó. */}
      <NightPanel id="fin-tecnica" values={values} title={<h3 id="fin" tabIndex={-1} ref={focusOnMount} className="text-3xl leading-tight font-extrabold focus:outline-none sm:text-4xl">{title}</h3>} />
      {children && <div className={`${card} flex flex-col gap-4 p-5 sm:p-7`}>{children}</div>}
      {failed && (
        <p role="alert" className="text-red-800 dark:text-red-300">
          No pudimos guardar esta sesión. <button type="button" className={linkBtn} onClick={onRetry}>Reintentar</button>
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {onAgain && <button type="button" className={btnPrimary} onClick={onAgain}>{again}</button>}
        <Link href={`/estudio/${courseId}/tecnicas`} className={btnSecondary}>Ver otras técnicas</Link>
      </div>
    </section>
  );
}

const quit = "-ml-2 inline-flex min-h-11 items-center rounded-lg px-2 font-semibold underline decoration-zinc-400 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-blue-500";

/**
 * Barra de una sesión en curso: salir, por dónde vas y (extra) el reloj. Mientras está en pantalla se ocultan
 * la cabecera y el menú, igual que en el simulacro. Sin total no hay barra: la sesión se mide por tiempo.
 */
export function SessionBar({ at, total, what = "Pregunta", courseId, onExit, exitLabel = "Salir", extra }: {
  at: number;
  total?: number;
  what?: string;
  courseId: string;
  /** Qué hacer al salir; por defecto, volver a la lista de técnicas. */
  onExit?: () => void;
  exitLabel?: string;
  extra?: ReactNode;
}) {
  useFocusChrome(true);
  const where = `${what} ${at}${total ? ` de ${total}` : ""}`;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        {onExit ? <button type="button" className={quit} onClick={onExit}>{exitLabel}</button> : <Link href={`/estudio/${courseId}/tecnicas`} className={quit}>Salir</Link>}
        <span className="flex items-baseline gap-4">
          <span className={`text-sm font-semibold tabular-nums ${muted}`}>{where}</span>
          {extra}
        </span>
      </div>
      {total !== undefined && <ProgressBar value={at - 1} max={total} label="Avance de la sesión" />}
    </div>
  );
}
