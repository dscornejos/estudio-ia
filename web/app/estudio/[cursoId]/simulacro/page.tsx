import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/study-ui";
import { repo } from "@/lib/study/mock-data";
import { MockExam } from "./mock-exam";

export const metadata: Metadata = { title: "Simulacro · Estudio IA" };

async function Exam({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  const mock = await repo.getMock(cursoId);
  if (!mock) {
    return <EmptyState title="Aún no hay simulacros">Sube un examen pasado para imitar su formato, o usaremos tu sílabo.</EmptyState>;
  }
  return <MockExam mock={mock} />;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/simulacro">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4">
      <h2 id="t" className="text-lg font-semibold">Simulacro</h2>
      <Suspense fallback={<p role="status">Cargando simulacro…</p>}>
        <Exam params={props.params} />
      </Suspense>
    </section>
  );
}
