import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type CSSProperties } from "react";
import { linkBtn, ListSkeleton, muted, PageShell } from "@/components/study-ui";
import { requireSession } from "@/lib/auth/page-session";
import { coverColor } from "@/lib/study/covers";
import { courseStage } from "@/lib/study/course-stage-query";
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
  const [{ data: course }, { data: plan }, { stage, cards }] = await Promise.all([
    supabase.from("courses").select("id, name, subject_area, exam_date").eq("id", cursoId).maybeSingle(),
    supabase
      .from("study_plans")
      .select("subject, domain, methods")
      .eq("course_id", cursoId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    courseStage(cursoId),
  ]);
  // Curso ajeno o inexistente: igual que si no existiera (RLS).
  if (!course) notFound();
  const methodName = (plan?.methods as { name?: string } | null)?.name;
  const domain = plan?.domain ?? course.subject_area;
  return (
    <div data-chrome className="flex flex-wrap items-center gap-x-3 gap-y-2 lg:sticky lg:top-6 lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-5 lg:self-start">
      <div style={{ "--tapa": coverColor(domain) } as CSSProperties} className="cuaderno min-w-0 flex-1 basis-36 py-1.5 pr-1.5 pl-[1.125rem] lg:flex-none lg:pt-9 lg:pr-4 lg:pb-14 lg:pl-7">
        <div className="rounded-[3px] bg-white px-3 py-1.5 text-[#0f2533]">
          <h1 className="font-serif text-lg leading-tight lg:text-xl font-semibold tracking-tight text-wrap hyphens-auto [hyphenate-limit-chars:14_4_4] [overflow-wrap:break-word]">{course.name}</h1>
          {domain && <p className="mt-1.5 hidden border-t lg:block border-[#e0437e]/50 pt-1.5 text-sm leading-snug text-[#465b65]">{domainLabel(domain)}</p>}
        </div>
      </div>
      <CourseTabs cursoId={cursoId} empty={stage !== "listo" && !cards} />
      <div className={`contents text-[0.95rem] lg:flex lg:flex-col lg:gap-1 ${muted}`}>
        <ExamDate courseId={cursoId} date={course.exam_date} days={daysUntil(course.exam_date)} />
        {daysUntil(course.exam_date) !== null && (
          <p className="hidden lg:block"><Link href={`/estudio/${cursoId}/plan`} className={linkBtn}>Ver mi camino</Link></p>
        )}
        {plan ? (
          <p className="hidden lg:block">Método: {methodName ?? "por definir"}.</p>
        ) : stage === "listo" && (
          <p className="hidden lg:block"><Link href={`/estudio/${cursoId}/plan`} className={linkBtn}>Generar mi plan</Link></p>
        )}
      </div>
    </div>
  );
}

export default function Layout({ children, params }: LayoutProps<"/estudio/[cursoId]">) {
  return (
    <PageShell>
      {/* Espacio abajo para la barra fija del celular (CourseTabs). */}
      <div data-course-grid className="grid gap-5 pb-20 lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:gap-12 lg:pb-0">
        <Suspense fallback={<ListSkeleton label="Cargando curso…" rows={1} />}>
          <Header params={params} />
        </Suspense>
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
      </div>
    </PageShell>
  );
}
