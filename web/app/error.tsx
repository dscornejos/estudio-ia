"use client";

import { Wordmark } from "@/components/brand";
import { btnPrimary, muted } from "@/components/styles";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-6 py-16">
      <Wordmark href="/" />
      <h1 className="text-3xl font-extrabold tracking-tight">Algo no salió bien</h1>
      <p role="alert" className={muted}>Tus datos están a salvo. Inténtalo de nuevo; si sigue fallando, vuelve en unos minutos.</p>
      <button type="button" onClick={() => retry()} className={`${btnPrimary} self-start`}>
        Reintentar
      </button>
    </main>
  );
}
