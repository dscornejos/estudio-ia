"use client";

import { useEffect, useState } from "react";
import { btnSecondary } from "@/components/study-ui";
import { resumeLabel } from "@/lib/generation/messages";

/** Etapas visibles; los umbrales coinciden con PROGRESS de lib/generation/run.ts. */
const STAGES = [
  { from: 0, label: "Leyendo tu material" },
  { from: 10, label: "Eligiendo la mejor metodología" },
  { from: 20, label: "Creando contenido con citas" },
  { from: 90, label: "Verificando y guardando" },
] as const;

export function stageIndex(progress: number): number {
  let i = 0;
  STAGES.forEach((s, idx) => {
    if (progress >= s.from) i = idx;
  });
  return i;
}

function clock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Estado de una generación en curso: barra real, etapa actual, tiempo transcurrido y un aviso
 * honesto cuando tarda (el modelo gratuito puede demorar varios minutos por bloque).
 */
export function GenerationProgress({ progress, what, retrying = false, job, onChange }: {
  progress: number;
  what: string;
  retrying?: boolean;
  /** Con el trabajo se puede cancelar y, si está en pausa, se dice cuándo sigue. */
  job?: { id: string; error_code: string | null; resume_at?: string | null } | null;
  /** Tras cancelar o reintentar, para volver a consultar sin esperar. */
  onChange?: () => void;
}) {
  const paused = job?.resume_at && job.error_code === "llm_quota_day" ? job.resume_at : null;
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (job && paused) return <Paused jobId={job.id} what={what} resumeAt={paused} onChange={onChange} />;
  const current = stageIndex(progress);
  const pct = Math.max(3, Math.min(99, progress));
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-medium">Preparando {what}…</p>
        <p className="text-sm tabular-nums text-zinc-600 dark:text-zinc-400">{clock(seconds)}</p>
      </div>
      <div
        role="progressbar"
        aria-label={`Progreso de ${what}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
      >
        <div className="bg-aurora animate-shimmer h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} />
      </div>
      <ol className="flex flex-col gap-1 text-sm">
        {STAGES.map((s, i) => (
          <li key={s.label} className={i < current ? "text-zinc-500" : i === current ? "font-medium" : "text-zinc-400 dark:text-zinc-500"} aria-current={i === current ? "step" : undefined}>
            <span aria-hidden="true" className="mr-2 inline-block w-4 text-center">{i < current ? "✓" : i === current ? "●" : "○"}</span>
            {s.label}
          </li>
        ))}
      </ol>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {retrying
          ? "La IA está saturada en este momento. Lo reintentamos solos en unos minutos; puedes salir de esta página."
          : seconds > 90
          ? "Sigue en marcha: la IA a veces tarda varios minutos. Puedes salir de esta página; el trabajo continúa y tus resultados te esperarán."
          : "Puedes seguir en otra pestaña mientras tanto."}
      </p>
      {job && <JobActions jobId={job.id} onChange={onChange} />}
    </div>
  );
}

/** Cuota diaria de la IA agotada: el trabajo espera y sigue solo. */
function Paused({ jobId, what, resumeAt, onChange }: { jobId: string; what: string; resumeAt: string; onChange?: () => void }) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
      <p className="font-medium">En pausa: la IA llegó a su límite de hoy</p>
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        Seguimos solos con {what} {resumeLabel(resumeAt)}. Lo que ya se creó está guardado y puedes usarlo; no hace falta que dejes esta página abierta.
      </p>
      <JobActions jobId={jobId} canResume onChange={onChange} />
    </div>
  );
}

function JobActions({ jobId, canResume = false, onChange }: { jobId: string; canResume?: boolean; onChange?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function act(action: "cancel" | "resume") {
    setBusy(true);
    const ok = await fetch(`/api/jobs/${jobId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) }).then((r) => r.ok, () => false);
    setFailed(!ok);
    setBusy(false);
    onChange?.();
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {canResume && <button type="button" className={btnSecondary} disabled={busy} onClick={() => void act("resume")}>Reintentar ahora</button>}
      <button type="button" className={btnSecondary} disabled={busy} onClick={() => void act("cancel")}>Cancelar</button>
      {failed && <span role="alert">No se pudo. Inténtalo de nuevo.</span>}
    </div>
  );
}
