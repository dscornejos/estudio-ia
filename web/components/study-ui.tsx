import type { ReactNode } from "react";
import { Wordmark } from "@/components/brand";
import { NavLinks } from "@/components/nav-links";
import type { Citation } from "@/lib/study/types";

export const btnPrimary =
  "rounded-lg bg-blue-700 px-4 py-2.5 font-medium text-white shadow-sm transition hover:bg-blue-800 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500";
export const btnSecondary =
  "rounded-lg border border-zinc-300 bg-white/60 px-4 py-2.5 font-medium transition hover:border-blue-400 hover:bg-blue-50 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900/60 dark:hover:border-blue-400 dark:hover:bg-zinc-800";

/** Tarjeta base de la interfaz. */
export const card = "rounded-xl border border-zinc-200 bg-white/70 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/60";

/** Bloque gris que late mientras carga algo (en vez de un texto "Cargando…"). */
export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-shimmer rounded-md bg-zinc-200 dark:bg-zinc-800 ${className}`} />;
}

export function ListSkeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <section className="animate-fade-up rounded-xl border border-dashed border-zinc-300 bg-white/40 p-6 dark:border-zinc-700 dark:bg-zinc-900/30">
      <h2 className="font-semibold">{title}</h2>
      {children && <p className="mt-1 text-zinc-600 dark:text-zinc-400">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </section>
  );
}

export function CitationChip({ source }: { source: Citation }) {
  return (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      Fuente: <span className="font-medium">{source.materialName}</span>, página {source.page}
    </p>
  );
}

export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max === 0 ? 0 : Math.round((value / max) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value} de ${max}`}
      className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700"
    >
      <div className="bg-aurora h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function PageShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-blue-700 focus:px-4 focus:py-2 focus:text-white">
        Saltar al contenido
      </a>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-10">
        <header data-chrome className="flex items-center justify-between gap-4">
          <Wordmark />
          <nav aria-label="Principal" className="flex gap-1 text-sm">
            <NavLinks />
          </nav>
        </header>
        <div id="contenido" tabIndex={-1} className="animate-fade-up flex flex-col gap-6 focus:outline-none">{children}</div>
      </main>
    </>
  );
}
