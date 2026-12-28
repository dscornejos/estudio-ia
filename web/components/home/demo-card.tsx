"use client";

import { useState } from "react";
import { btnPrimary, btnSecondary } from "@/components/styles";

/** Muestra real de lo que hace la app: una ficha y la página del libro de donde salió. */
export function DemoCard() {
  const [shown, setShown] = useState(false);
  const source = "Su activación estimula la adenilato ciclasa, aumenta el AMPc y relaja el músculo liso bronquial.";
  return (
    <div className="grid items-start gap-5 md:grid-cols-2 md:gap-0">
      <figure className="rounded-[3px] bg-[#fdfdf8] px-6 py-7 font-serif text-[#0f2533] shadow-[0_18px_40px_rgb(10_31_45/0.16)] sm:px-9 md:-rotate-1">
        <p className="text-lg font-semibold">Receptores adrenérgicos</p>
        <p className="mt-3 leading-[1.75]">
          Los receptores β₂ se encuentran en el músculo liso bronquial, vascular y uterino.{" "}
          {shown ? <mark className="[--mark:#ffe267]">{source}</mark> : source}{" "}
          Por ese motivo los agonistas selectivos son el tratamiento de elección en la crisis asmática.
        </p>
        <figcaption className="mt-5 flex justify-between text-sm text-[#465b65]">
          <span>Apuntes de Farmacología</span>
          <span>214</span>
        </figcaption>
      </figure>
      <div className="relative rounded-md border border-zinc-200 bg-surface shadow-[0_18px_40px_rgb(10_31_45/0.16)] md:mt-12 md:-ml-8 md:rotate-1 dark:border-zinc-700">
        <p className="border-b-2 border-franja px-6 py-3 font-semibold">Flashcard de tu material</p>
        <div className="flex min-h-64 flex-col items-start gap-4 p-6">
          <p className="font-serif text-xl">¿Qué efecto tienen los agonistas β₂ sobre el músculo liso bronquial?</p>
          <div aria-live="polite" className="w-full">
            {shown && (
              <div className="animate-fade-up border-t border-zinc-200 pt-4 dark:border-zinc-700">
                <p className="font-serif text-lg font-semibold">Lo relajan: sube el AMPc y se produce broncodilatación.</p>
                <p className="mt-3 text-sm">Fuente: <mark>Apuntes de Farmacología, página 214</mark></p>
              </div>
            )}
          </div>
          <button type="button" className={`${shown ? btnSecondary : btnPrimary} mt-auto`} onClick={() => setShown((v) => !v)}>
            {shown ? "Ocultar respuesta" : "Mostrar respuesta"}
          </button>
        </div>
      </div>
    </div>
  );
}
