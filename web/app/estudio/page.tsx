import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NewCourseForm } from "@/components/material/new-course-form";
import { EmptyState, PageShell, ListSkeleton } from "@/components/study-ui";
import { domainLabel } from "@/lib/study/domains";
import { daysUntil, examLabel } from "@/lib/study/suggestions";
import { sessionOrRedirect } from "./session";

export const metadata: Metadata = { title: "Mis cursos · Estudiora" };

async function Courses() {
  const sb = await sessionOrRedirect();
  const [courses, due] = await Promise.all([
    sb.from("courses").select("id, name, subject_area, exam_date").order("created_at", { ascending: false }),
    sb.from("card_schedule").select("course_id").lte("due_at", new Date().toISOString()).limit(5000),
  ]);
  if (courses.error) return <EmptyState title="No pudimos cargar tus cursos">Inténtalo de nuevo en un momento.</EmptyState>;
  const dueBy = new Map<string, number>();
  // Si falla el conteo de repasos, la lista igual se muestra pero sin decir "nada pendiente".
  const dueKnown = !due.error;
  for (const r of due.data ?? []) dueBy.set(r.course_id, (dueBy.get(r.course_id) ?? 0) + 1);
  if (!courses.data?.length) {
    return (
      <>
        <EmptyState title="Aún no tienes cursos">Crea el primero y sube tu material: apuntes, libros, sílabo o exámenes pasados.</EmptyState>
        <NewCourseForm />
      </>
    );
  }
  return (
    <>
    <ul className="grid gap-4 sm:grid-cols-2">
      {courses.data.map((c) => {
        const n = dueBy.get(c.id) ?? 0;
        const days = daysUntil(c.exam_date);
        return (
          <li key={c.id} className="animate-fade-up rounded-xl border border-zinc-200 bg-white/70 p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/60">
            <h2 className="font-semibold">
              <Link href={`/estudio/${c.id}/${n > 0 ? "flashcards" : "material"}`} className="underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600">
                {c.name}
              </Link>
            </h2>
            {c.subject_area && <p className="text-sm text-zinc-600 dark:text-zinc-400">{domainLabel(c.subject_area)}</p>}
            <p className="mt-2 text-sm">{!dueKnown ? "No pudimos contar tus repasos de hoy" : n > 0 ? `${n} ${n === 1 ? "tarjeta" : "tarjetas"} para repasar hoy` : "Nada pendiente hoy"}</p>
            {days !== null && <p className="mt-1 text-sm font-medium text-violet-700 dark:text-violet-300">{examLabel(days)}</p>}
          </li>
        );
      })}
    </ul>
    <details className="group">
      <summary className="cursor-pointer py-2 font-medium underline-offset-2 hover:underline">Crear otro curso</summary>
      <div className="mt-2"><NewCourseForm /></div>
    </details>
    </>
  );
}

export default function Page() {
  return (
    <PageShell>
      <h1 className="text-2xl font-semibold tracking-tight">Mis cursos</h1>
      <Suspense fallback={<ListSkeleton label="Cargando tus cursos…" />}>
        <Courses />
      </Suspense>
    </PageShell>
  );
}
