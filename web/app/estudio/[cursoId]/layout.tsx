import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell, ListSkeleton } from "@/components/study-ui";
import { requireSession } from "@/lib/auth/page-session";
import { domainLabel } from "@/lib/study/domains";
import { createClient } from "@/lib/supabase/server";
import { daysUntil } from "@/lib/study/suggestions";
import { ExamDate } from "./exam-date";
import { CourseTabs } from "./course-tabs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Header({ params }: { params: Promise<{ cursoId: string }> }) {
  await requireSession();
  const { cursoId } = await params;
  if (!UUID.test(cursoId)) notFound();
  const supabase = await createClient();
  const [{ data: course }, { data: plan }] = await Promise.all([
    supabase.from("courses").select("id, name, subject_area, exam_date").eq("id", cursoId).maybeSingle(),
    supabase
      .from("study_plans")
      .select("subject, domain, methods")
      .eq("course_id", cursoId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  // Curso ajeno o inexistente: igual que si no existiera (RLS).
  if (!course) notFound();
  const methodName = (plan?.methods as { name?: string } | null)?.name;
  return (
    <>
      <div data-chrome>
        <Link href="/estudio" className="text-sm underline underline-offset-2">← Mis cursos</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{course.name}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {plan
            ? `${domainLabel(plan.domain)}. Método: ${methodName ?? "por definir"}.`
            : "Sube tu material y genera el plan para que la IA elija cómo estudiar."}
        </p>
        <ExamDate courseId={cursoId} date={course.exam_date} days={daysUntil(course.exam_date)} />
      </div>
      <CourseTabs cursoId={cursoId} />
    </>
  );
}

export default function Layout({ children, params }: LayoutProps<"/estudio/[cursoId]">) {
  return (
    <PageShell>
      <Suspense fallback={<ListSkeleton label="Cargando curso…" />}>
        <Header params={params} />
      </Suspense>
      {children}
    </PageShell>
  );
}
