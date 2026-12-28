import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NewCourseForm } from "@/components/material/new-course-form";
import { EmptyState, PageShell, ListSkeleton } from "@/components/study-ui";
import { domainLabel } from "@/lib/study/domains";
import { FirstSteps } from "@/components/home/first-steps";
import { InstallHint } from "@/components/home/install-hint";
import { TodayPanel } from "@/components/home/today-panel";
import { studyPreferences } from "@/lib/study/queries";
import { daysUntil, examLabel } from "@/lib/study/suggestions";
import { activity, dailyGoal, pickToday, type TodayCourse } from "@/lib/study/today";
import { courseCounts, recentReviews } from "@/lib/study/today-queries";
import { sessionOrRedirect } from "./session";

export const metadata: Metadata = { title: "Mis cursos · Estudiora" };

async function Courses() {
  const sb = await sessionOrRedirect();
  const courses = await sb.from("courses").select("id, name, subject_area, exam_date").order("created_at", { ascending: false });
  if (courses.error) return <EmptyState title="No pudimos cargar tus cursos">Inténtalo de nuevo en un momento.</EmptyState>;
  if (!courses.data?.length) {
    return (
      <>
        <FirstSteps done={{ course: false, material: false, cards: false, review: false }} />
        <NewCourseForm />
      </>
    );
  }
  const [counts, reviews, prefs] = await Promise.all([
    courseCounts(sb, courses.data.map((c) => c.id)),
    recentReviews(sb),
    studyPreferences(sb),
  ]);
  // Sin los conteos no se inventa un "qué toca": la lista igual se muestra.
  const list: TodayCourse[] | null = counts && courses.data.map((c) => ({ id: c.id, name: c.name, examDays: daysUntil(c.exam_date), ...counts.get(c.id)! }));
  const action = list && pickToday(list);
  const act = reviews && activity(reviews);
  // La guía de arranque es para quien nunca repasó, no para quien vuelve tras meses.
  const ever = reviews && reviews.length === 0 ? await sb.from("reviews").select("id", { count: "exact", head: true }) : null;
  const neverReviewed = !!ever && !ever.error && ever.count === 0;
  const totalDue = list?.reduce((n, c) => n + c.due, 0) ?? 0;
  return (
    <>
    {action && act && <TodayPanel action={action} activity={act} goal={dailyGoal(prefs.daily_cards, act.today, totalDue)} />}
    {list && neverReviewed && (
      <FirstSteps done={{ course: true, material: list.some((c) => c.materials > 0), cards: list.some((c) => c.cards > 0), review: false }} />
    )}
    <InstallHint />
    <h2 className="sr-only">Todos los cursos</h2>
    <ul className="grid gap-4 sm:grid-cols-2">
      {courses.data.map((c) => {
        const n = counts?.get(c.id)?.due ?? 0;
        const days = daysUntil(c.exam_date);
        return (
          <li key={c.id} className="animate-fade-up rounded-xl border border-zinc-200 bg-white/70 p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/60">
            <h3 className="font-semibold">
              <Link href={`/estudio/${c.id}/${n > 0 ? "flashcards" : "material"}`} className="underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600">
                {c.name}
              </Link>
            </h3>
            {c.subject_area && <p className="text-sm text-zinc-600 dark:text-zinc-400">{domainLabel(c.subject_area)}</p>}
            <p className="mt-2 text-sm">{!counts ? "No pudimos contar tus repasos de hoy" : n > 0 ? `${n} ${n === 1 ? "tarjeta" : "tarjetas"} para repasar hoy` : "Nada pendiente hoy"}</p>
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
