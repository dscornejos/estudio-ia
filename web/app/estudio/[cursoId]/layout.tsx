import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/study-ui";
import { isUuid } from "@/lib/material/api";
import { createClient } from "@/lib/supabase/server";
import { CourseTabs } from "./course-tabs";

async function Header({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  // RLS: solo devuelve la materia si es del usuario con sesión.
  const supabase = await createClient();
  const { data: course } = await supabase.from("courses").select("id, name, subject_area").eq("id", cursoId).maybeSingle();
  if (!course) notFound();
  return (
    <>
      <div>
        <Link href="/estudio" className="text-sm underline underline-offset-2">← Mis cursos</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{course.name}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {course.subject_area ?? "Materia sin clasificar"}.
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
