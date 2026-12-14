import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EmptyState, ProgressBar, ListSkeleton } from "@/components/study-ui";
import { isUuid } from "@/lib/material/api";
import { courseProgress } from "@/lib/study/queries";
import { suggest } from "@/lib/study/suggestions";
import { sessionOrRedirect } from "../../session";

export const metadata: Metadata = { title: "Progreso · Estudiora" };

const dayLabel = (n: number) => (n === 0 ? "Hoy" : n === 1 ? "Mañana" : `En ${n} días`);

async function Progress({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  const sb = await sessionOrRedirect();
  const p = await courseProgress(sb, cursoId);
  if ("error" in p) return <EmptyState title="No pudimos cargar tu progreso">Recarga la página en un momento.</EmptyState>;
  if (p.totals.cards === 0 && p.topics.length === 0) {
    return (
      <EmptyState
        title="Aún no hay progreso"
        action={<Link href={`/estudio/${cursoId}/flashcards`} className="underline underline-offset-2">Ir a flashcards para generar tarjetas</Link>}
      >
        Tu dominio por tema aparecerá cuando repases tarjetas o hagas un simulacro.
      </EmptyState>
    );
  }
  const tips = suggest(p, { mocks: p.mocks.length });
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="sug" className="flex flex-col gap-3">
        <h2 id="sug" className="text-lg font-semibold">Sugerencias para hoy</h2>
        <ul className="flex flex-col gap-2">
          {tips.map((t) => (
            <li key={t.id} className={`rounded-xl border p-4 ${t.tone === "urgent" ? "border-violet-400 bg-blue-50 dark:bg-zinc-900" : "border-zinc-200 bg-white/60 dark:border-zinc-800 dark:bg-zinc-900/50"}`}>
              <Link href={`/estudio/${cursoId}/${t.section}`} className="font-medium underline-offset-2 hover:underline">{t.title} →</Link>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{t.text}</p>
            </li>
          ))}
        </ul>
      </section>
      <p>
        {p.totals.cards} tarjetas · {p.totals.mastered} dominadas · {p.totals.due} para repasar hoy
      </p>

      <section aria-labelledby="dom" className="flex flex-col gap-3">
        <h2 id="dom" className="text-lg font-semibold">Dominio por tema</h2>
        <ul className="flex flex-col gap-4">
          {p.topics.map((t) => (
            <li key={t.topic_id ?? "sin-tema"} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{t.name}</span>
                <span className="text-sm">{t.domain === null ? "Sin datos" : `${t.domain}%`}</span>
              </div>
              <ProgressBar value={t.domain ?? 0} max={100} label={`Dominio de ${t.name}`} />
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {t.cards} tarjetas ({t.mastered} dominadas, {t.learning} aprendiendo, {t.new} nuevas)
                {t.mock_accuracy !== null && ` · simulacros: ${Math.round(t.mock_accuracy * 100)}% de acierto en ${t.mock_questions} preguntas`}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="prox" className="flex flex-col gap-3">
        <h2 id="prox" className="text-lg font-semibold">Próximos repasos</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {p.upcoming.map((u) => (
            <li key={u.in_days} className="rounded-lg border border-zinc-300 p-3 dark:border-zinc-700">
              <p className="text-sm text-zinc-600 dark:text-zinc-400">{dayLabel(u.in_days)}</p>
              <p className="text-lg font-semibold">{u.count}</p>
            </li>
          ))}
        </ul>
      </section>

      {p.mocks.length > 0 && (
        <section aria-labelledby="sim" className="flex flex-col gap-3">
          <h2 id="sim" className="text-lg font-semibold">Últimos simulacros</h2>
          <ul className="flex flex-col gap-1">
            {p.mocks.map((m) => (
              <li key={m.attempt_id} className="text-sm">
                {m.title}: {m.max_score ? `${m.score ?? 0} de ${m.max_score}` : "para autoevaluar"} ·{" "}
                {new Date(m.submitted_at).toLocaleDateString("es-PE", { timeZone: "America/Lima" })}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function Page(props: PageProps<"/estudio/[cursoId]/progreso">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4">
      <h2 id="t" className="text-lg font-semibold">Tu progreso</h2>
      <Suspense fallback={<ListSkeleton label="Cargando progreso…" />}>
        <Progress params={props.params} />
      </Suspense>
    </section>
  );
}
