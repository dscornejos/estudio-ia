import Link from "next/link";
import { card, linkBtn, muted } from "@/components/study-ui";
import { isUuid } from "@/lib/material/api";
import { courseMaterial, courseProfile, recommendationsFor } from "@/lib/study/learner/queries";
import { weekPlan } from "@/lib/study/learner/recommend";
import { courseProgress } from "@/lib/study/queries";
import { daysUntil } from "@/lib/study/suggestions";
import { TECHNIQUES, techniqueHref } from "@/lib/study/techniques";
import { sessionOrRedirect } from "../../session";

const dayName = (n: number) => {
  const d = new Date(Date.now() + n * 86_400_000).toLocaleDateString("es-PE", { timeZone: "America/Lima", weekday: "long" });
  return n === 0 ? "Hoy" : n === 1 ? "Mañana" : d[0].toLocaleUpperCase("es") + d.slice(1);
};

/** Tu semana: repasos que vencen y un tema de foco por día, según lo que cuesta. Sin IA. */
export async function WeekPlan({ courseId }: { courseId: string }) {
  if (!isUuid(courseId)) return null;
  const sb = await sessionOrRedirect();
  const [p, progress, course, material] = await Promise.all([
    courseProfile(sb, courseId),
    courseProgress(sb, courseId),
    sb.from("courses").select("exam_date").eq("id", courseId).maybeSingle(),
    courseMaterial(sb, courseId),
  ]);
  if (!p || !p.settings.adapt_session || "error" in progress || course.error || progress.totals.cards === 0) return null;
  const days = weekPlan({
    topics: p.profile.topics,
    upcoming: progress.upcoming,
    recommendations: await recommendationsFor(sb, courseId, p, material),
    byTopic: material?.byTopic,
    examDays: daysUntil(course.data?.exam_date as string | null | undefined),
  });
  const focused = days.some((d) => d.topic);
  return (
    <section aria-labelledby="semana" className="flex flex-col gap-3">
      <h2 id="semana" className="text-xl font-bold">Tu semana</h2>
      <p className={`max-w-prose ${muted}`}>
        {focused
          ? "Los temas que más te cuestan salen más días. Cambia sola a medida que respondes."
          : "Por ahora solo tus repasos. Cuando respondas algo más de cada tema, aquí te diremos en cuál concentrarte cada día."}{" "}
        <Link href={`/estudio/${courseId}/perfil`} className={linkBtn}>Ver cómo aprendo</Link>
      </p>
      <ol className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700/70`}>
        {days.map((d) => (
          <li key={d.inDays} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-3.5">
            <span className="w-24 font-bold">{dayName(d.inDays)}</span>
            <span className="min-w-0 flex-1 basis-56">
              {d.exam === "hoy" ? (
                <strong>Tu examen</strong>
              ) : d.exam === "manana" ? (
                "Repaso general y descanso: mañana es el examen."
              ) : d.topic ? (
                <Link href={d.technique ? techniqueHref(courseId, d.technique, d.topic.id) : `/estudio/${courseId}/ejercicios`} className={linkBtn}>
                  {d.technique ? TECHNIQUES[d.technique].name : "Ejercicios"}: {d.topic.name}
                </Link>
              ) : (
                <span className={muted}>{d.reviews > 0 ? "Solo repasar" : "Libre"}</span>
              )}
            </span>
            <span className={`text-sm tabular-nums ${muted}`}>{d.reviews === 0 ? "Sin repasos" : d.reviews === 1 ? "1 repaso" : `${d.reviews} repasos`}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
