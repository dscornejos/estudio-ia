import { ListSkeleton } from "@/components/study-ui";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ExerciseList } from "./exercise-list";

export const metadata: Metadata = { title: "Ejercicios · Estudiora" };

async function Body({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  return <ExerciseList cursoId={cursoId} />;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/ejercicios">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4">
      <h2 id="t" className="text-lg font-semibold">Ejercicios</h2>
      <Suspense fallback={<ListSkeleton label="Cargando…" />}>
        <Body params={props.params} />
      </Suspense>
    </section>
  );
}
