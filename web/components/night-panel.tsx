import type { ReactNode } from "react";
import { Aurora } from "@/components/aurora";

/**
 * Cierre de una sesión: cada tarjeta o pregunta (values, de 0 a 1) enciende una cortina de la aurora.
 * La luz es decorativa: el resultado va siempre también en title y children.
 */
export function NightPanel({ id, title, values, children }: { id: string; title: ReactNode; values: number[]; children?: ReactNode }) {
  const lit = values.some((v) => v > 0);
  return (
    <section className="relative isolate -mx-4 overflow-hidden bg-linear-to-b from-noche to-noche-alta text-white sm:mx-0 sm:rounded-2xl">
      <div className={`flex flex-col gap-3 px-5 pt-6 sm:px-8 sm:pt-8 ${lit ? "" : "pb-6 sm:pb-8"}`}>
        {title}
        {children}
      </div>
      {lit && <Aurora id={id} values={values} rays={Math.max(2, Math.round(84 / values.length))} className="mt-2 h-28 w-full sm:h-36" />}
    </section>
  );
}
