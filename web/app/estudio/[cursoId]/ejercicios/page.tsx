import { ListSkeleton } from "@/components/study-ui";
import { NeedsMaterial } from "@/components/study/first-material";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Exercises } from "./exercise-list";

export const metadata: Metadata = { title: "Ejercicios · Estudiora" };

async function Body({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  return <NeedsMaterial section="ejercicios" courseId={cursoId}><Exercises cursoId={cursoId} /></NeedsMaterial>;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/ejercicios">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-5">
      <h2 id="t" className="text-2xl font-bold">Ejercicios</h2>
      <Suspense fallback={<ListSkeleton label="Cargando…" />}>
        <Body params={props.params} />
      </Suspense>
    </section>
  );
}
