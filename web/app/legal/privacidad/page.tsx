import type { Metadata } from "next";
import { Wordmark } from "@/components/brand";
import { PRIVACY_VERSION } from "@/lib/legal";

export const metadata: Metadata = { title: "Política de privacidad · Estudiora" };

export default function Page() {
  const version = PRIVACY_VERSION;
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-6 py-10">
      <div className="mb-6"><Wordmark href="/" /></div>
      <h1 className="text-3xl font-extrabold">Política de privacidad</h1>
      <p>Versión {version}. Borrador en preparación.</p>
      <p className="text-zinc-700 dark:text-zinc-300">
        Este documento se redacta en una unidad posterior y lo revisará un abogado antes del lanzamiento.
        Mientras tanto, la app solo se usa en desarrollo.
      </p>
    </main>
  );
}
