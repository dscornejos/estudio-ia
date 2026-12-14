import Link from "next/link";
import type { ReactNode } from "react";
import type { Citation } from "@/lib/study/types";

export const btnPrimary =
  "rounded-md bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60";
export const btnSecondary =
  "rounded-md border border-zinc-400 px-4 py-2 font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:hover:bg-zinc-800";

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-lg border border-dashed border-zinc-300 p-6 dark:border-zinc-700">
      <h2 className="font-medium">{title}</h2>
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
      <div className="h-full bg-blue-700 transition-[width] dark:bg-blue-400" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function PageShell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <nav aria-label="Principal" className="flex justify-end gap-4 text-sm">
        <Link href="/estudio" className="underline underline-offset-2">Mis cursos</Link>
        <Link href="/cuenta" className="underline underline-offset-2">Mi cuenta</Link>
      </nav>
      {children}
    </main>
  );
}
