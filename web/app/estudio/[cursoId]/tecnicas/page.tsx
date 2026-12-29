import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { btnPrimary, card, EmptyState, linkBtn, ListSkeleton, muted } from "@/components/study-ui";
import { isUuid } from "@/lib/material/api";
import { courseRecommendations } from "@/lib/study/learner/queries";
import { domainLabel } from "@/lib/study/domains";
import { countMaterial } from "@/lib/study/technique-material";
import { techniqueMaterial } from "@/lib/study/technique-queries";
import { isAvailable, techniqueHref, techniquesFor, type Technique } from "@/lib/study/techniques";
import { sessionOrRedirect } from "../../session";

export const metadata: Metadata = { title: "Técnicas · Estudiora" };

/** Qué falta para poder hacerla y dónde conseguirlo. */
function missing(t: Technique, courseId: string) {
  const base = `/estudio/${courseId}`;
  if (t.needs.cards || t.needs.gaps || (t.usesAi && t.needs.topics)) return { text: "Necesita más flashcards.", href: `${base}/flashcards`, cta: "Crear flashcards" };
  if (t.needs.cases) return { text: "Necesita casos clínicos.", href: `${base}/ejercicios`, cta: "Generar ejercicios" };
  return { text: t.needs.topics ? "Necesita ejercicios de al menos dos temas." : "Necesita ejercicios con solución por pasos.", href: `${base}/ejercicios`, cta: "Generar ejercicios" };
}

async function Techniques({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  const sb = await sessionOrRedirect();
  const [m, recs] = await Promise.all([techniqueMaterial(sb, cursoId), courseRecommendations(sb, cursoId)]);
  if ("error" in m) return <EmptyState title="No pudimos cargar tus técnicas">Recarga la página en un momento.</EmptyState>;
  const counts = countMaterial(m.items);
  const all = techniquesFor(m.domain);
  // Primero lo que conviene por cómo responde; el resto, en el orden de la materia.
  const byRec = new Map(recs.map((r, i) => [r.techniqueId, { ...r, rank: i }]));
  const rank = (t: Technique) => byRec.get(t.id)?.rank ?? recs.length;
  const ready = all.filter((t) => isAvailable(t, counts)).sort((a, b) => rank(a) - rank(b));
  const later = all.filter((t) => !isAvailable(t, counts));
  const [first, ...rest] = ready;
  const rec = first && byRec.get(first.id);
  return (
    <div className="flex flex-col gap-8">
      <p className="max-w-prose">
        Distintas formas de practicar lo que ya tienes, con las más útiles {rec ? "según cómo respondes" : <>para {m.domain && m.domain !== "general" ? domainLabel(m.domain).toLowerCase() : "tu materia"}</>} primero.
        Salen de tu material y casi ninguna usa la IA.
      </p>
      {first && (
        <section aria-labelledby="primera" className={`${card} flex flex-col items-start gap-3 p-5 sm:p-7`}>
          <h3 id="primera" className="text-2xl font-bold">{first.name}{rec?.topicName && <> de <span className="font-serif">{rec.topicName}</span></>}</h3>
          <p className="max-w-prose text-lg">{first.what}</p>
          <p className={`max-w-prose ${muted}`}>{rec ? rec.why : first.why}{rec && <> <Link href={`/estudio/${cursoId}/perfil`} className={linkBtn}>Ver cómo aprendo</Link></>}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link href={techniqueHref(cursoId, first.id, rec?.topicId)} className={btnPrimary}>Empezar<span className="sr-only"> {first.name}</span></Link>
            <span className={`text-sm ${muted}`}>Unos {first.minutes} minutos</span>
          </div>
        </section>
      )}
      {rest.length > 0 && (
        <ul className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700`}>
          {rest.map((t) => (
            <li key={t.id} className="relative flex flex-col gap-1 p-4 transition-colors hover:bg-zinc-50 sm:px-5 dark:hover:bg-zinc-800/60">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="text-lg font-bold">
                  {/* Todo el renglón es pulsable. */}
                  <Link href={techniqueHref(cursoId, t.id)} className="rounded-sm after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">{t.name}</Link>
                </h3>
                <span className={`shrink-0 text-sm ${muted}`}>{t.minutes} min{t.usesAi && ", usa la IA"}</span>
              </div>
              <p className="max-w-prose">{t.what}</p>
            </li>
          ))}
        </ul>
      )}
      {later.length > 0 && (
        <section aria-labelledby="luego" className="flex flex-col gap-3">
          <h3 id="luego" className="text-lg font-bold">{ready.length ? "Cuando tengas más material" : "Qué necesitas para empezar"}</h3>
          <ul className="flex flex-col gap-3">
            {later.map((t) => {
              const n = missing(t, cursoId);
              return (
                <li key={t.id} className="max-w-prose">
                  <span className="font-semibold">{t.name}.</span> <span className={muted}>{t.what}</span>{" "}
                  {n.text} <Link href={n.href} className={linkBtn}>{n.cta}<span className="sr-only"> para {t.name}</span></Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function Page(props: PageProps<"/estudio/[cursoId]/tecnicas">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-5">
      <h2 id="t" className="text-2xl font-bold">Técnicas de estudio</h2>
      <Suspense fallback={<ListSkeleton label="Cargando técnicas…" />}>
        <Techniques params={props.params} />
      </Suspense>
    </section>
  );
}
