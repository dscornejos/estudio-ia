import type { Metadata } from "next";
import { TERMS_VERSION } from "@/lib/legal";

export const metadata: Metadata = { title: "Términos · Estudio IA" };

export default function Page() {
  const version = TERMS_VERSION;
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Términos</h1>
      <p>Versión {version}. Borrador en preparación.</p>
      <p className="text-zinc-700 dark:text-zinc-300">
        Este documento se redacta en una unidad posterior y lo revisará un abogado antes del lanzamiento.
        Mientras tanto, la app solo se usa en desarrollo.
      </p>
    </main>
  );
}
