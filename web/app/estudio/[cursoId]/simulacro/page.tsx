import type { Metadata } from "next";
import { Suspense } from "react";
import { MockExam } from "./mock-exam";

export const metadata: Metadata = { title: "Simulacro · Estudio IA" };

async function Body({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  return <MockExam cursoId={cursoId} />;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/simulacro">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4">
      <h2 id="t" className="text-lg font-semibold">Simulacro</h2>
      <Suspense fallback={<p role="status">Cargando…</p>}>
        <Body params={props.params} />
      </Suspense>
    </section>
  );
}
