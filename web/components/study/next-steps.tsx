import Link from "next/link";
import { btnSecondary, card, muted } from "@/components/study-ui";
import type { Suggestion } from "@/lib/study/suggestions";

/** Hasta tres siguientes pasos, cada uno con su porqué. */
export function NextSteps({ courseId, steps }: { courseId: string; steps: Suggestion[] }) {
  if (steps.length === 0) return null;
  return (
    <section aria-labelledby="siguiente" className="flex flex-col gap-3">
      <h3 id="siguiente" className="text-lg font-bold">Qué te conviene hacer ahora</h3>
      <ol className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700`}>
        {steps.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 sm:px-5">
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-bold">{s.title}</p>
              <p className={muted}>{s.why}</p>
            </div>
            <Link href={`/estudio/${courseId}/${s.tab}`} className={btnSecondary}>{s.cta}</Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
