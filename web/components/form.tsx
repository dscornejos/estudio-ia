import type { ReactNode } from "react";
import { Aurora } from "@/components/aurora";
import { Wordmark } from "@/components/brand";
import { btnPrimary, field, muted } from "@/components/styles";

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
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="font-semibold">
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
        className={field}
      />
      {hint && (
        <p id={`${name}-hint`} className={`text-sm ${muted}`}>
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
      className={`rounded-[0.625rem] px-4 py-3 ${ok ? "bg-blue-100 text-blue-950 dark:bg-blue-900 dark:text-blue-50" : "bg-red-100 text-red-950 dark:bg-red-950 dark:text-red-100"}`}
    >
      {children}
    </p>
  );
}

export function Submit({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <button type="submit" disabled={pending} className={btnPrimary}>
      {pending ? "Un momento…" : children}
    </button>
  );
}

/** Pantallas de cuenta: el formulario a un lado y el cielo al otro (arriba, en el celular). */
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:grid-rows-1">
      <div aria-hidden="true" className="relative h-32 overflow-hidden bg-linear-to-b from-noche to-noche-alta sm:h-44 lg:order-2 lg:h-auto">
        <Aurora id="cielo-cuenta" values={[0.35, 0.6, 0.45, 0.85, 0.7, 1, 0.8]} className="absolute inset-x-0 bottom-0 h-full w-full lg:h-3/4" />
      </div>
      <main className="flex w-full max-w-md flex-col gap-6 justify-self-center px-5 py-8 sm:px-6 lg:justify-center lg:py-12">
        <Wordmark href="/" />
        <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
        {children}
      </main>
    </div>
  );
}
