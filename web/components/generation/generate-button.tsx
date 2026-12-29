"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CountSelect } from "@/components/generation/count-select";
import { activeJob } from "@/lib/generation/client";
import { btnPrimary, btnSecondary, card, linkBtn } from "@/components/study-ui";
import { GenerationProgress } from "@/components/generation/progress";
import { isRetrying, jobErrorMessage } from "@/components/study/generation";

type Props = {
  /** Ruta POST de generación, p. ej. /api/courses/{id}/mocks. */
  endpoint: string;
  label: string;
  /** Qué se está preparando, para el aviso de progreso ("tus ejercicios"). */
  what?: string;
  /** Si el trabajo ya estaba en marcha al abrir la página, se retoma su progreso. */
  resume: { courseId: string; kind: "exercises" | "mock" };
  /** Cantidades a elegir; la primera es la inicial. */
  counts: number[];
  /** Opciones que se envían junto con la cantidad (undefined = no se envía). */
  params?: Record<string, unknown>;
  /** Controles extra (temas, dificultad), plegados junto con la cantidad. */
  options?: (state: { busy: boolean }) => ReactNode;
  /** Línea siempre visible bajo el botón: qué se va a pedir y cuánto cuesta. */
  note?: (count: number) => ReactNode;
  /** Botón discreto: en la pantalla ya hay algo más importante que hacer. */
  quiet?: boolean;
  /** Oculta la cantidad cuando la decide el servidor. */
  hideCount?: boolean;
  /** Se llama cuando el trabajo termina bien. */
  onDone: (warnings: string[]) => void;
};

const POLL_MS = 2000;
const PAUSED_POLL_MS = 30_000;
const MAX_POLLS = 300; // 10 min

async function problemText(res: Response): Promise<string> {
  const p = (await res.json().catch(() => null)) as { title?: string; detail?: string } | null;
  return [p?.title, p?.detail].filter(Boolean).join(". ") || "No se pudo completar la acción.";
}

/** Pide generar con IA y sigue el trabajo (GET /api/jobs/{id}) hasta que termine. */
export function GenerateButton({ endpoint, label, what = "tu material de estudio", resume, counts, params, options, note, quiet = false, hideCount = false, onDone }: Props) {
  const [count, setCount] = useState(counts[0]);
  const [progress, setProgress] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [job, setJob] = useState<{ id: string; error_code: string | null; resume_at?: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(false);
  const panel = useId();
  const [isError, setIsError] = useState(false);
  const alive = useRef(true);
  /** Corta la espera entre consultas: tras cancelar o reintentar se quiere ver el cambio enseguida. */
  const wake = useRef<() => void>(() => undefined);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  /** Sigue un trabajo hasta que termina. getJob lo crea o devuelve el que ya estaba en marcha. */
  const follow = useCallback(async (getJob: () => Promise<string>) => {
    setBusy(true);
    setIsError(false);
    setMsg("");
    setProgress(0);
    setRetrying(false);
    setJob(null);
    try {
      const job_id = await getJob();
      let wait = POLL_MS;
      for (let i = 0; i < MAX_POLLS && alive.current; i++) {
        await new Promise<void>((r) => {
          wake.current = r;
          setTimeout(r, wait);
        });
        if (!alive.current) return;
        const jr = await fetch(`/api/jobs/${job_id}`);
        if (!jr.ok) throw new Error(await problemText(jr));
        const j = (await jr.json()) as { status: string; progress?: number; error_code: string | null; resume_at?: string | null; result: { created?: number; warnings?: string[]; duplicates?: number } | null };
        setProgress(j.progress ?? 0);
        setJob({ id: job_id, error_code: j.error_code, resume_at: j.resume_at });
        setRetrying(isRetrying(j.status, j.error_code));
        // En pausa hasta que se renueve la cuota: se pregunta menos y la espera no cuenta como demora.
        const paused = j.status === "pendiente" && j.error_code === "llm_quota_day";
        wait = paused ? PAUSED_POLL_MS : POLL_MS;
        if (paused) i = -1;
        if (j.status === "hecho") {
          const n = j.result?.created ?? 0;
          setMsg(n === 0 ? "No encontramos contenido nuevo en tu material. Prueba subiendo más." : `Listo: ${n} ${n === 1 ? "generado" : "generados"}.`);
          done.current(j.result?.warnings ?? []);
          return;
        }
        if (j.status === "error") throw new Error(jobErrorMessage(j.error_code));
      }
      if (alive.current) throw new Error("Está tardando más de lo normal. Vuelve a esta página en unos minutos.");
    } catch (e) {
      if (!alive.current) return;
      setIsError(true);
      setMsg(e instanceof Error ? e.message : "No se pudo completar la acción.");
    } finally {
      if (alive.current) setBusy(false);
    }
  }, []);

  const { courseId, kind } = resume;
  useEffect(() => {
    alive.current = true;
    void activeJob(courseId, kind).then((id) => {
      if (id && alive.current) void follow(async () => id);
    });
    return () => {
      alive.current = false;
    };
  }, [courseId, kind, follow]);

  const run = () =>
    follow(async () => {
      const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...(hideCount ? {} : { count }), ...params }) });
      if (!res.ok) throw new Error(await problemText(res));
      return ((await res.json()) as { job_id: string }).job_id;
    });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={quiet ? btnSecondary : btnPrimary} onClick={() => void run()} disabled={busy} aria-busy={busy}>
          {busy ? "Generando…" : label}
        </button>
        {!busy && (
          <button type="button" className={`${linkBtn} min-h-11 px-1`} aria-expanded={open} aria-controls={panel} onClick={() => setOpen((v) => !v)}>
            {open ? "Ocultar" : "Opciones"}
          </button>
        )}
      </div>
      <div id={panel} hidden={!open || busy} className={`${card} animate-fade-up flex-col items-start gap-3 p-4 not-[[hidden]]:flex`}>
        {!hideCount && <CountSelect value={count} options={counts} disabled={busy} onChange={setCount} />}
        {options?.({ busy })}
      </div>
      {!busy && note?.(count)}
      {busy && <GenerationProgress progress={progress} what={what} retrying={retrying} job={job} onChange={() => wake.current()} />}
      {msg && (
        <p role={isError ? "alert" : "status"} className={isError ? "text-red-800 dark:text-red-300" : "text-zinc-700 dark:text-zinc-300"}>
          {msg}
        </p>
      )}
    </div>
  );
}
