import { ListSkeleton } from "@/components/study-ui";
import { NeedsMaterial } from "@/components/study/first-material";
import type { Metadata } from "next";
import { Suspense } from "react";
import { MockExam } from "./mock-exam";

export const metadata: Metadata = { title: "Simulacros · Estudiora" };

async function Body({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  return <NeedsMaterial section="simulacro" courseId={cursoId}><MockExam cursoId={cursoId} /></NeedsMaterial>;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/simulacro">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-5">
      <h2 id="t" data-chrome className="text-2xl font-bold">Simulacros</h2>
      <Suspense fallback={<ListSkeleton label="Cargando…" />}>
        <Body params={props.params} />
      </Suspense>
    </section>
  );
}
