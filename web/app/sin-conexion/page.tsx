import type { Metadata } from "next";
import { LogoMark } from "@/components/brand";
import { OfflineHome } from "./offline-home";

export const metadata: Metadata = { title: "Sin conexión · Estudiora", robots: { index: false } };

/** Lo que se abre sin internet (public/sw.js). Estática e igual para todos: los datos salen del dispositivo. */
export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-6">
      <p data-chrome className="inline-flex items-center gap-2.5 text-xl font-extrabold tracking-tight">
        <LogoMark />
        Estudiora
      </p>
      <OfflineHome />
    </main>
  );
}
