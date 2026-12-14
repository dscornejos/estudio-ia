import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/study-ui";
import { repo } from "@/lib/study/mock-data";
import { CourseTabs } from "./course-tabs";

async function Header({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  const course = await repo.getCourse(cursoId);
  if (!course) notFound();
  return (
    <>
      <div>
        <Link href="/estudio" className="text-sm underline underline-offset-2">← Mis cursos</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{course.name}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {course.subject}. Método sugerido: {course.methodology}.
        </p>
      </div>
      <CourseTabs cursoId={cursoId} />
    </>
  );
}

export default function Layout({ children, params }: LayoutProps<"/estudio/[cursoId]">) {
  return (
    <PageShell>
      <Suspense fallback={<p role="status">Cargando curso…</p>}>
        <Header params={params} />
      </Suspense>
      {children}
    </PageShell>
  );
}
