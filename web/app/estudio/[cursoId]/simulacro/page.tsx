import { ListSkeleton } from "@/components/study-ui";
import type { Metadata } from "next";
import { Suspense } from "react";
import { MockExam } from "./mock-exam";

export const metadata: Metadata = { title: "Simulacro · Estudiora" };

async function Body({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  return <MockExam cursoId={cursoId} />;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/simulacro">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-5">
      <h2 id="t" data-chrome className="text-2xl font-bold">Simulacro</h2>
      <Suspense fallback={<ListSkeleton label="Cargando…" />}>
        <Body params={props.params} />
      </Suspense>
    </section>
  );
}
