import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ComponentType } from "react";
import { EmptyState, linkBtn, ListSkeleton, muted } from "@/components/study-ui";
import type { TechniqueProps } from "@/components/techniques/session";
import { TopicPicker } from "@/components/techniques/topic-picker";
import { isUuid } from "@/lib/material/api";
import { techniqueMaterial } from "@/lib/study/technique-queries";
import { isTechnique, TECHNIQUES, type TechniqueId } from "@/lib/study/techniques";
import { sessionOrRedirect } from "../../../session";
import { AudioReview } from "./audio-review";
import { ConceptMaps } from "./concept-maps";
import { ExpressReview } from "./express-review";
import { FadedExamples } from "./faded-examples";
import { FreeRecall } from "./free-recall";
import { GapFill } from "./gap-fill";
import { ImageOcclusion } from "./image-occlusion";
import { MixedSession } from "./mixed-session";
import { StagedCase } from "./staged-case";
import { TopicSheet } from "./topic-sheet";

type Props = PageProps<"/estudio/[cursoId]/tecnicas/[tecnica]">;

const SCREENS: Record<TechniqueId, ComponentType<TechniqueProps>> = {
  "recuerdo-libre": FreeRecall,
  "sesion-mixta": MixedSession,
  "ejemplos-guiados": FadedExamples,
  "caso-por-etapas": StagedCase,
  completar: GapFill,
  "repaso-expres": ExpressReview,
  audio: AudioReview,
  ficha: TopicSheet,
  imagenes: ImageOcclusion,
  mapa: ConceptMaps,
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tecnica } = await params;
  return { title: `${isTechnique(tecnica) ? TECHNIQUES[tecnica].name : "Técnicas"} · Estudiora` };
}

async function Screen({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { cursoId, tecnica } = await params;
  if (!isUuid(cursoId) || !isTechnique(tecnica)) notFound();
  const { tema } = await searchParams;
  const topicId = typeof tema === "string" && isUuid(tema) ? tema : null;
  const sb = await sessionOrRedirect();
  const m = await techniqueMaterial(sb, cursoId, topicId);
  if ("error" in m) return <EmptyState title="No pudimos cargar tu material">Recarga la página en un momento.</EmptyState>;
  const t = TECHNIQUES[tecnica];
  const View = SCREENS[tecnica];
  // Un tema que ya no existe se trata como "todos".
  const topic = m.topics.some((x) => x.id === topicId) ? topicId : null;
  return (
    <>
      <div data-chrome data-tool-head className="flex flex-col gap-3">
        <h2 id="t" className="text-2xl font-bold">{t.name}</h2>
        {/* Al terminar se esconde (data-result): lo primero es el resultado. */}
        <div data-intro className="flex flex-col gap-3">
        <p className="max-w-prose">{t.what}</p>
        <details className={`max-w-prose ${muted}`}>
          <summary className="font-medium">Por qué funciona</summary>
          <p className="mt-1">{t.why}</p>
        </details>
        <TopicPicker key={topic} topics={m.topics} value={topic} />
        </div>
      </div>
      <View key={topic ?? "todos"} courseId={cursoId} topicId={topic} topics={m.topics} items={m.items} />
    </>
  );
}

export default async function Page(props: Props) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-6">
      <Suspense fallback={<ListSkeleton label="Cargando la técnica…" />}>
        <Volver params={props.params} />
        <Screen params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </section>
  );
}

async function Volver({ params }: Pick<Props, "params">) {
  const { cursoId } = await params;
  return <p data-chrome data-tool-head className="-mb-3"><Link href={`/estudio/${cursoId}/tecnicas`} className={`${linkBtn} inline-block py-1`}>Todas las técnicas</Link></p>;
}
