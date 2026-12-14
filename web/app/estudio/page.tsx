import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, PageShell } from "@/components/study-ui";
import { repo } from "@/lib/study/mock-data";

export const metadata: Metadata = { title: "Mis cursos · Estudio IA" };

async function Courses() {
  const courses = await repo.listCourses();
  if (courses.length === 0) {
    return <EmptyState title="Aún no tienes cursos">Crea un curso y sube tu primer material.</EmptyState>;
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {courses.map((c) => (
        <li key={c.id} className="rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
          <h2 className="font-semibold">
            <Link href={`/estudio/${c.id}/material`} className="underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600">
              {c.name}
            </Link>
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{c.subject} · {c.materialCount} archivos</p>
          <p className="mt-2 text-sm">{c.dueCards > 0 ? `${c.dueCards} tarjetas para repasar hoy` : "Nada pendiente hoy"}</p>
        </li>
      ))}
    </ul>
  );
}

export default function Page() {
  return (
    <PageShell>
      <h1 className="text-2xl font-semibold tracking-tight">Mis cursos</h1>
      <Suspense fallback={<p role="status">Cargando cursos…</p>}>
        <Courses />
      </Suspense>
    </PageShell>
  );
}
