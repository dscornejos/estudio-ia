import type { ReactNode } from "react";
import { Wordmark } from "@/components/brand";

export function Field({
  label,
  name,
  type = "text",
  autoComplete,
  error,
  hint,
  defaultValue,
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  error?: string;
  hint?: string;
  defaultValue?: string;
}) {
  const describedBy = [hint ? `${name}-hint` : null, error ? `${name}-error` : null].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className="rounded-lg border border-zinc-300 bg-white/60 px-3 py-2.5 transition focus:border-violet-500 focus:outline-2 focus:outline-offset-2 focus:outline-violet-500 aria-[invalid=true]:border-red-700 dark:border-zinc-700 dark:bg-zinc-900/60"
      />
      {hint && (
        <p id={`${name}-hint`} className="text-sm text-zinc-600 dark:text-zinc-400">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${name}-error`} className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

export function Notice({ ok, children }: { ok?: boolean; children: ReactNode }) {
  return (
    <p
      role={ok ? "status" : "alert"}
      className={`rounded-md border p-3 ${ok ? "border-green-700 text-green-900 dark:text-green-300" : "border-red-700 text-red-900 dark:text-red-300"}`}
    >
      {children}
    </p>
  );
}

export function Submit({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-blue-700 px-4 py-2.5 font-medium text-white shadow-sm transition hover:bg-blue-800 active:scale-[0.98] focus:outline-2 focus:outline-offset-2 focus:outline-violet-500 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
    >
      {pending ? "Un momento…" : children}
    </button>
  );
}

export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-16">
      <Wordmark href="/" size="text-lg" />
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children}
    </main>
  );
}
