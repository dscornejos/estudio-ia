import type { Metadata } from "next";
import { Suspense } from "react";
import { CitationChip, EmptyState } from "@/components/study-ui";
import { repo } from "@/lib/study/mock-data";

export const metadata: Metadata = { title: "Ejercicios · Estudio IA" };

async function List({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  const items = await repo.listExercises(cursoId);
  if (items.length === 0) {
    return <EmptyState title="Aún no hay ejercicios">Genera ejercicios de un tema cuando tengas material listo.</EmptyState>;
  }
  return (
    <ol className="flex flex-col gap-4">
      {items.map((e, i) => (
        <li key={e.id} className="flex flex-col gap-3 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
          <h3 className="font-semibold">Ejercicio {i + 1} <span className="font-normal text-zinc-600 dark:text-zinc-400">· {e.topic}</span></h3>
          <p>{e.statement}</p>
          <details className="rounded-md border border-zinc-300 p-3 dark:border-zinc-700">
            <summary className="cursor-pointer font-medium">Pista</summary>
            <p className="mt-2">{e.hint}</p>
          </details>
          <details className="rounded-md border border-zinc-300 p-3 dark:border-zinc-700">
            <summary className="cursor-pointer font-medium">Solución paso a paso</summary>
            <ol className="mt-2 list-decimal pl-6">
              {e.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
            <p className="mt-2 font-medium">Respuesta: {e.answer}</p>
          </details>
          <CitationChip source={e.source} />
        </li>
      ))}
    </ol>
  );
}

export default function Page(props: PageProps<"/estudio/[cursoId]/ejercicios">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4">
      <h2 id="t" className="text-lg font-semibold">Ejercicios</h2>
      <Suspense fallback={<p role="status">Cargando ejercicios…</p>}>
        <List params={props.params} />
      </Suspense>
    </section>
  );
}
