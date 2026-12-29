import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NewCourseForm } from "@/components/material/new-course-form";
import { EmptyState, linkBtn, ListSkeleton, muted, PageShell } from "@/components/study-ui";
import { CourseCover } from "@/components/home/course-cover";
import { FirstSteps } from "@/components/home/first-steps";
import { InstallHint } from "@/components/home/install-hint";
import { TodayPanel } from "@/components/home/today-panel";
import { RefreshWhile } from "@/components/study/refresh-while";
import { materialStatuses } from "@/lib/study/material-status";
import { stageOf } from "@/lib/study/course-stage";
import { bucketOf } from "@/lib/study/learner/profile";
import { examAside, examToday } from "@/lib/study/exam/activity";
import { examResults, loadExamPath } from "@/lib/study/exam/queries";
import { courseProfile, recommendationsFor } from "@/lib/study/learner/queries";
import { personalizeToday } from "@/lib/study/learner/today";
import { studyPreferences } from "@/lib/study/queries";
import { daysUntil, examLabel } from "@/lib/study/suggestions";
import { newToday } from "@/lib/study/pace";
import { activity, dailyGoal, pickToday, type TodayAction, type TodayCourse } from "@/lib/study/today";
import { courseCounts, reviewDays } from "@/lib/study/today-queries";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sessionOrRedirect } from "./session";

export const metadata: Metadata = { title: "Mis cursos · Estudiora" };

/**
 * Con un examen por delante, el siguiente paso sale de su camino: es la portada, salvo que otro curso tenga
 * repasos vencidos; entonces va como segundo paso.
 */
async function withExam(sb: SupabaseClient, action: TodayAction, list: TodayCourse[], dailyCards: number): Promise<TodayAction> {
  const exam = list.filter((c) => c.examDays !== null && c.cards > 0).sort((a, b) => a.examDays! - b.examDays!)[0];
  const course = list.find((c) => c.id === action.courseId)!;
  const [found, general] = await Promise.all([
    exam ? loadExamPath(sb, exam.id, { dailyCards, hasCards: true }) : null,
    exam?.id === course.id ? action : personalized(sb, action, course),
  ]);
  if (!exam || !found) return exam?.id === course.id ? personalized(sb, action, course) : general;
  const shown = { courseName: exam.name, path: found.path, activity: found.activity };
  if (exam.id === course.id || found.examDays === 0 || (course.due === 0 && found.path.days[0].tasks.some((t) => !t.done))) {
    return examToday({ ...action, courseId: exam.id }, { ...shown, due: exam.due, examDays: found.examDays });
  }
  return course.due > 0 ? examAside(general, shown) : general;
}

/** Ajusta el siguiente paso a lo que la app aprendió; si no se puede leer el perfil, queda el general. */
async function personalized(sb: SupabaseClient, action: TodayAction, course: TodayCourse): Promise<TodayAction> {
  if (course.cards === 0) return action;
  const p = await courseProfile(sb, course.id);
  if (!p?.settings.adapt_session) return action;
  const measured = p.profile.time.known ? p.profile.time.value.best : null;
  return personalizeToday(action, {
    due: course.due,
    cards: course.cards,
    courseName: course.name,
    profile: p.profile,
    recommendations: await recommendationsFor(sb, course.id, p),
    bestTime: p.settings.best_time ?? measured,
    now: bucketOf(new Date().toISOString()),
  });
}

async function Courses() {
  const sb = await sessionOrRedirect();
  const [courses, counts, reviews, prefs] = await Promise.all([
    sb.from("courses").select("id, name, subject_area, exam_date").order("created_at", { ascending: false }),
    courseCounts(sb),
    reviewDays(sb),
    studyPreferences(sb),
  ]);
  if (courses.error) return <EmptyState title="No pudimos cargar tus cursos">Inténtalo de nuevo en un momento.</EmptyState>;
  if (!courses.data?.length) {
    return (
      <>
        <NewCourseForm />
        <FirstSteps done={{ course: false, material: false, cards: false, review: false }} />
      </>
    );
  }
  // Sin los conteos no se inventa un "qué toca": la lista igual se muestra.
  const act = reviews && activity(reviews);
  const list: TodayCourse[] | null = counts && courses.data.map((c) => {
    const n = counts.get(c.id) ?? { reviews: 0, fresh: 0, cards: 0, materials: 0 };
    const entering = newToday({ daily: prefs.daily_cards, done: act?.today ?? 0, reviews: n.reviews, fresh: n.fresh });
    return { id: c.id, name: c.name, examDays: daysUntil(c.exam_date), cards: n.cards, materials: n.materials, due: n.reviews + entering, waiting: n.fresh - entering };
  });
  // Los conteos solo ven archivos listos: a un curso sin ninguno hay que preguntarle si ya subió algo.
  const bare = list?.filter((c) => c.materials === 0 && c.cards === 0) ?? [];
  if (bare.length > 0) {
    const data = await materialStatuses(sb, bare.map((c) => c.id));
    for (const c of bare) {
      const stage = stageOf((data ?? []).filter((u) => u.course_id === c.id).map((u) => u.status), 0);
      if (stage === "leyendo" || stage === "fallido") c.upload = stage;
    }
  }
  const general = list && pickToday(list);
  const action = general && (await withExam(sb, general, list, prefs.daily_cards));
  const over = courses.data.filter((c) => c.exam_date && daysUntil(c.exam_date) === null);
  const results = await examResults(sb, over.map((c) => c.id));
  const toClose = results ? over.filter((c) => !results.some((r) => r.course_id === c.id && r.exam_date === c.exam_date)) : [];
  // La guía de arranque es para quien nunca repasó, no para quien vuelve tras meses.
  const ever = reviews && reviews.length === 0 ? await sb.from("reviews").select("id", { count: "exact", head: true }) : null;
  const neverReviewed = !!ever && !ever.error && ever.count === 0;
  const totalDue = list?.reduce((n, c) => n + c.due, 0) ?? 0;
  return (
    <>
    {bare.some((c) => c.upload === "leyendo") && <RefreshWhile />}
    {action && act && <TodayPanel action={action} activity={act} goal={dailyGoal(prefs.daily_cards, act.today, totalDue)} />}
    {toClose.map((c) => (
      <p key={c.id} className="flex flex-wrap items-baseline gap-x-3">
        <span>Ya pasó tu examen de <span className="font-serif font-semibold">{c.name}</span>.</span>
        <Link href={`/estudio/${c.id}/plan`} className={`${linkBtn} py-1`}>Contar cómo te fue</Link>
      </p>
    ))}
    {list && neverReviewed && (
      <FirstSteps done={{ course: true, material: list.some((c) => c.materials > 0), cards: list.some((c) => c.cards > 0), review: false }} />
    )}
    <InstallHint />
    <section aria-labelledby="cursos" className="mt-4 flex flex-col gap-5">
      <h2 id="cursos" className="text-2xl font-bold">Mis cursos</h2>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4">
        {courses.data.map((c) => {
          const n = list?.find((x) => x.id === c.id)?.due ?? 0;
          const days = daysUntil(c.exam_date);
          return (
            <li key={c.id} className="group relative flex flex-col gap-3">
              <CourseCover name={c.name} domain={c.subject_area} href={`/estudio/${c.id}/${n > 0 ? "flashcards" : "material"}`} />
              <div className="text-[0.95rem] leading-snug">
                <p className={n > 0 ? "font-bold" : muted}>{!counts ? "No pudimos contar tus repasos de hoy" : n > 0 ? `${n} ${n === 1 ? "tarjeta" : "tarjetas"} para hoy` : "Nada pendiente hoy"}</p>
                {days !== null && <p className="relative z-10"><Link href={`/estudio/${c.id}/plan`} className={`${linkBtn} inline-block py-1`}>{examLabel(days)}</Link></p>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
    <details>
      <summary className={`${linkBtn} w-fit py-2`}>Crear otro curso</summary>
      <div className="mt-3"><NewCourseForm /></div>
    </details>
    </>
  );
}

export default function Page() {
  return (
    <PageShell>
      <h1 className="sr-only">Tu estudio de hoy</h1>
      <Suspense fallback={<ListSkeleton label="Cargando tus cursos…" />}>
        <Courses />
      </Suspense>
    </PageShell>
  );
}
