"use client";

import { Wordmark } from "@/components/brand";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-6 py-16">
      <Wordmark href="/" size="text-lg" />
      <h1 className="text-2xl font-semibold tracking-tight">Algo no salió bien</h1>
      <p role="alert" className="text-zinc-600 dark:text-zinc-400">Tus datos están a salvo. Inténtalo de nuevo; si sigue fallando, vuelve en unos minutos.</p>
      <button type="button" onClick={reset} className="self-start rounded-lg bg-blue-700 px-4 py-2.5 font-medium text-white transition hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500">
        Reintentar
      </button>
    </main>
  );
}
