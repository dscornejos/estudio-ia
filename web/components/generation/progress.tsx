"use client";

import { useEffect, useState } from "react";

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
export function GenerationProgress({ progress, what, retrying = false }: { progress: number; what: string; retrying?: boolean }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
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
    </div>
  );
}
