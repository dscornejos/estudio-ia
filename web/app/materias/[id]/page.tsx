import type { Metadata } from "next";
import { Suspense } from "react";
import { requireSession } from "../session";
import { CourseView } from "./course-view";

export const metadata: Metadata = { title: "Materia · Estudio IA" };

async function Course({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  return <CourseView courseId={id} />;
}

export default function Page({ params }: PageProps<"/materias/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-16">
      <Suspense fallback={<p>Cargando la materia…</p>}>
        <Course params={params} />
      </Suspense>
    </main>
  );
}
