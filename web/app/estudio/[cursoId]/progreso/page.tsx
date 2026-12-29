import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { card, EmptyState, linkBtn, ListSkeleton, muted, ProgressBar } from "@/components/study-ui";
import { NeedsMaterial } from "@/components/study/first-material";
import { SectionTitle } from "@/components/study/section-title";
import { isUuid } from "@/lib/material/api";
import { NextSteps } from "@/components/study/next-steps";
import { pathSteps } from "@/lib/study/exam/activity";
import { loadExamPath } from "@/lib/study/exam/queries";
import { courseProgress, courseSuggestions } from "@/lib/study/queries";
import { sessionOrRedirect } from "../../session";

export const metadata: Metadata = { title: "Progreso · Estudiora" };

/** Día de la semana corto, en hora de Lima. */
const dayLabel = (n: number) =>
  n === 0 ? "Hoy" : new Date(Date.now() + n * 86_400_000).toLocaleDateString("es-PE", { timeZone: "America/Lima", weekday: "short" }).replace(".", "");

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function Progress({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  const sb = await sessionOrRedirect();
  const p = await courseProgress(sb, cursoId);
  if ("error" in p) return <EmptyState title="No pudimos cargar tu progreso">Recarga la página en un momento.</EmptyState>;
  const exam = await loadExamPath(sb, cursoId, { dailyCards: p.daily, hasCards: p.totals.cards > 0 });
  const steps = await courseSuggestions(sb, cursoId, p, exam && pathSteps(cursoId, exam));
  const busiest = Math.max(1, ...p.upcoming.map((u) => u.count));
  if (p.totals.cards === 0 && p.topics.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <NextSteps courseId={cursoId} steps={steps} />
        <EmptyState title="Aún no hay progreso">Tu dominio por tema aparecerá cuando repases tarjetas o hagas un simulacro.</EmptyState>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-10">
      <NextSteps courseId={cursoId} steps={steps} />
      <section aria-labelledby="total" className="flex flex-col gap-3">
        <h3 id="total" className="text-xl font-bold">Dominas {p.totals.mastered} de {p.totals.cards} tarjetas</h3>
        <ProgressBar value={p.totals.mastered} max={p.totals.cards} label="Tarjetas dominadas" />
        <p className={muted}>{p.totals.due === 0 ? "Hoy no tienes repasos pendientes." : p.totals.due === 1 ? "Hoy te toca repasar 1." : `Hoy te toca repasar ${p.totals.due}.`}
          {p.totals.waiting > 0 && ` ${p.totals.waiting === 1 ? "Queda 1 nueva, que entrará" : `Quedan ${p.totals.waiting} nuevas, que irán entrando`} otro día para no pasar de ${p.daily} diarias.`}</p>
      </section>

      <section aria-labelledby="dom" className="flex flex-col gap-3">
        <h3 id="dom" className="text-xl font-bold">Dominio por tema</h3>
        <p className={`max-w-prose ${muted}`}>Sube cuando tus tarjetas aguantan más días sin repaso y cuando aciertas en simulacros. Los ejercicios sueltos cuentan en <Link href={`/estudio/${cursoId}/perfil`} className={linkBtn}>Cómo aprendes</Link>.</p>
        <ul className="flex flex-col gap-6">
          {p.topics.map((t) => (
            <li key={t.topic_id ?? "sin-tema"} className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-serif text-lg font-semibold">{t.name}</span>
                <span className="font-bold tabular-nums">{t.domain === null ? "Sin datos" : `${t.domain}%`}</span>
              </div>
              <ProgressBar value={t.domain ?? 0} max={100} label={`Dominio de ${t.name}`} />
              <p className={`text-[0.95rem] ${muted}`}>
                {t.cards > 0 && `${count(t.cards, "tarjeta", "tarjetas")}: ${count(t.mastered, "dominada", "dominadas")}, ${t.learning} aprendiendo, ${count(t.new, "nueva", "nuevas")}. `}
                {t.mock_accuracy !== null && `En simulacros, ${Math.round(t.mock_accuracy * 100)}% de acierto en ${count(t.mock_questions, "pregunta", "preguntas")}.`}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="prox" className="flex flex-col gap-3">
        <h3 id="prox" className="text-xl font-bold">Próximos repasos</h3>
        <ol className={`${card} flex items-stretch gap-1.5 p-4 sm:gap-3 sm:p-6`}>
          {p.upcoming.map((u) => (
            <li key={u.in_days} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
              <span className={`flex h-32 w-full flex-col justify-end text-center tabular-nums ${u.count > 0 ? "font-bold" : muted}`}>
                {u.count}
                <span aria-hidden="true" className={`mt-1 block w-full rounded-t-[3px] ${u.in_days === 0 ? "bg-franja" : "bg-blue-500 dark:bg-blue-400"}`} style={{ height: `${Math.max(2, (u.count / busiest) * 100)}px` }} />
              </span>
              <span className={`text-center text-xs sm:text-sm ${muted}`}>{dayLabel(u.in_days)}</span>
            </li>
          ))}
        </ol>
      </section>

      {p.mocks.length > 0 && (
        <section aria-labelledby="sim" className="flex flex-col gap-3">
          <h3 id="sim" className="text-xl font-bold">Últimos simulacros</h3>
          <ul className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700`}>
            {p.mocks.map((m) => (
              <li key={m.attempt_id} className="flex items-baseline justify-between gap-4 px-4 py-3 sm:px-5">
                <span className="min-w-0">
                  <span className="block font-semibold">{m.title}</span>
                  <span className={`text-[0.95rem] ${muted}`}>{new Date(m.submitted_at).toLocaleDateString("es-PE", { timeZone: "America/Lima", day: "numeric", month: "long" })}</span>
                </span>
                <span className="shrink-0 font-bold tabular-nums">{m.max_score ? `${m.score ?? 0} de ${m.max_score}` : "Para autoevaluar"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

async function Gate({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  await sessionOrRedirect();
  return <NeedsMaterial section="progreso" courseId={cursoId}><Progress params={params} /></NeedsMaterial>;
}

async function Title({ params }: { params: Promise<{ cursoId: string }> }) {
  return <SectionTitle courseId={(await params).cursoId} pair="progreso" at="progreso" />;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/progreso">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-5">
      <Suspense fallback={<ListSkeleton label="Cargando progreso…" />}>
        <Title params={props.params} />
        <Gate params={props.params} />
      </Suspense>
    </section>
  );
}
