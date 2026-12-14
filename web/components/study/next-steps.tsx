import Link from "next/link";
import { btnSecondary, card } from "@/components/study-ui";
import type { Suggestion } from "@/lib/study/suggestions";

/** Hasta tres siguientes pasos, cada uno con su porqué. */
export function NextSteps({ courseId, steps }: { courseId: string; steps: Suggestion[] }) {
  if (steps.length === 0) return null;
  return (
    <section aria-labelledby="siguiente" className="flex flex-col gap-3">
      <h3 id="siguiente" className="text-lg font-semibold">Qué te conviene hacer ahora</h3>
      <ol className="flex flex-col gap-3">
        {steps.map((s) => (
          <li key={s.id} className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`}>
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-medium">{s.title}</p>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">{s.why}</p>
            </div>
            <Link href={`/estudio/${courseId}/${s.tab}`} className={btnSecondary}>{s.cta}</Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
