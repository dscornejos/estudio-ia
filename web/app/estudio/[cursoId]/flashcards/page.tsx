import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { btnSecondary, EmptyState, linkBtn, ListSkeleton, muted } from "@/components/study-ui";
import { FirstMaterial } from "@/components/study/first-material";
import { SectionTitle } from "@/components/study/section-title";
import { isUuid } from "@/lib/material/api";
import { sessionCards, sessionLength } from "@/lib/study/learner/profile";
import { learnerEvents, learnerSettings } from "@/lib/study/learner/queries";
import { courseStage } from "@/lib/study/course-stage-query";
import { dueCards, studyPreferences } from "@/lib/study/queries";
import { sessionOrRedirect } from "../../session";
import { FocusMode } from "./focus-mode";
import { DueReview } from "@/components/offline/due-review";
import { OfflineToggle } from "@/components/offline/toggle";
import { currentUser } from "@/lib/supabase/server";
import { GenerateButton } from "./generate-button";
import { ReviewSession, type ReviewCard } from "./review-session";

export const metadata: Metadata = { title: "Flashcards · Estudiora" };

function Heading({ courseId, children }: { courseId: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <SectionTitle courseId={courseId} pair="flashcards" at="flashcards" />
      {children}
    </div>
  );
}

async function Due({ params, searchParams }: { params: Promise<{ cursoId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { cursoId } = await params;
  const practice = (await searchParams).practica === "1";
  if (!isUuid(cursoId)) notFound();
  const sb = await sessionOrRedirect();
  const userId = (await currentUser())!.id; // sessionOrRedirect ya comprobó que hay sesión
  const [prefs, settings, recent] = await Promise.all([studyPreferences(sb), learnerSettings(sb), learnerEvents(sb)]);
  const adapt = !!settings?.adapt_session;
  const events = adapt ? recent : null;
  const size = events ? sessionCards(prefs.daily_cards, sessionLength(events)) : { cards: prefs.daily_cards, reason: null };
  const r = await dueCards(sb, cursoId, size.cards, practice, adapt, prefs.daily_cards);
  if ("error" in r) {
    return (
      <>
        <Heading courseId={cursoId} />
        <EmptyState title="No pudimos cargar tus tarjetas">Recarga la página en un momento.</EmptyState>
      </>
    );
  }
  const { count: owned } = r.cards.length > 0 ? { count: r.total } : await sb.from("card_schedule").select("study_item_id", { count: "exact", head: true }).eq("course_id", cursoId);
  const { stage } = await courseStage(cursoId);
  const cards: ReviewCard[] = r.cards.map((c) => ({
    id: c.id,
    front: c.front,
    back: c.back ?? "",
    topic: c.topic,
    source: !c.source || "deleted" in c.source ? null : { fileName: c.source.file_name ?? "", page: c.source.page ?? 0 },
  }));
  return (
    <>
      <Heading courseId={cursoId}>
        {(owned || cards.length > 0) && (
          <div data-chrome className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link href={`/estudio/${cursoId}/tecnicas/audio`} className={`${linkBtn} inline-flex min-h-11 items-center`}>Escuchar</Link>
            {cards.length > 0 && <FocusMode />}
          </div>
        )}
      </Heading>
      {cards.length === 0 ? (
        owned ? (
          <EmptyState
            title="Estás al día con tus repasos"
            action={<Link href={`/estudio/${cursoId}/flashcards?practica=1`} className={btnSecondary}>Practicar igual</Link>}
          >
            Volverán a salir cuando toque. Si tienes el examen cerca, puedes practicar las menos afianzadas sin cambiar tu calendario.
          </EmptyState>
        ) : stage !== "listo" ? (
          <FirstMaterial section="flashcards" courseId={cursoId} stage={stage} />
        ) : (
          <EmptyState title="Tu material está listo" action={<GenerateButton courseId={cursoId} />}>Crea tus primeras tarjetas y empieza a repasar. Cada una cita la página de donde sale.</EmptyState>
        )
      ) : practice ? (
        <ReviewSession key={cards.map((c) => c.id).join()} practiceOnly cards={cards} total={r.total} courseId={cursoId} userId={userId} />
      ) : (
        <>
        {r.ahead && <p className={muted}>Ya terminaste lo de hoy. Estas son nuevas, por si quieres adelantar.</p>}
        <DueReview cards={cards} total={r.total} freshLeft={r.freshLeft} courseId={cursoId} userId={userId} />
        </>
      )}
      {(owned || cards.length > 0) && <div data-chrome className="mt-2 flex flex-col gap-4">
      {stage === "listo" ? (
        <GenerateButton courseId={cursoId} reviewing={cards.length > 0} label="Generar más flashcards" />
      ) : (
        <p><Link href={`/estudio/${cursoId}/material`} className={linkBtn}>Sube material</Link> y crearemos más tarjetas con él, cada una con su página.</p>
      )}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {size.reason ?? `Repasas hasta ${prefs.daily_cards} por sesión.`}{adapt && " Primero salen las que más riesgo tienes de olvidar."}{" "}
        <Link href={`/estudio/${cursoId}/perfil`} className={linkBtn}>Ver cómo aprendo</Link>{" · "}
        <Link href="/cuenta#preferencias" className={linkBtn}>Cambiar mis preferencias</Link>
      </p>
      <OfflineToggle userId={userId} />
      </div>}
    </>
  );
}

export default function Page(props: PageProps<"/estudio/[cursoId]/flashcards">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4 sm:gap-5">
      <Suspense fallback={<ListSkeleton label="Cargando tarjetas…" />}>
        <Due params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </section>
  );
}
