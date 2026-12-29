import { Suspense, type ReactNode } from "react";
import { Wordmark } from "@/components/brand";
import { NavLinks } from "@/components/nav-links";
import { OfflineAgent } from "@/components/offline/agent";
import { muted } from "@/components/styles";
import type { Citation } from "@/lib/study/types";

export { btnDanger, btnPrimary, btnSecondary, card, field, footAction, linkBtn, muted, warning } from "@/components/styles";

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
    <section className="rounded-xl border-2 border-dashed border-zinc-300 p-6 sm:p-8 dark:border-zinc-600">
      <h3 className="text-xl font-bold">{title}</h3>
      {children && <p className={`mt-1.5 max-w-prose ${muted}`}>{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </section>
  );
}

/** Cita del material, con pasada de resaltador en el archivo y la página. */
export function CitationChip({ source }: { source: Citation }) {
  return (
    <p className="text-sm">
      Fuente: <mark>{source.materialName}, página {source.page}</mark>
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
      className="h-2 w-full overflow-hidden rounded-full bg-zinc-300/70 dark:bg-zinc-700"
    >
      <div className="h-full bg-blue-500 dark:bg-blue-400 rounded-full transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Marco de las pantallas con sesión. narrow: una sola columna de lectura (formularios, cuenta). */
export function PageShell({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  const width = narrow ? "max-w-3xl" : "max-w-5xl";
  return (
    <>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-blue-700 focus:px-4 focus:py-2 focus:text-white">
        Saltar al contenido
      </a>
      <header data-chrome className={`mx-auto flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 sm:px-6 sm:pt-5 ${width}`}>
        <Wordmark />
        <nav aria-label="Principal" className="flex flex-wrap gap-1">
          <NavLinks />
        </nav>
      </header>
      <main className={`mx-auto flex w-full flex-1 flex-col px-4 pt-3 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 sm:pb-12 ${width}`}>
        <div id="contenido" tabIndex={-1} className="flex flex-col gap-6 focus:outline-none">{children}</div>
      </main>
      <Suspense fallback={null}><OfflineAgent /></Suspense>
    </>
  );
}
