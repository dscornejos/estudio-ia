import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { btnPrimary, card, EmptyState, linkBtn, ListSkeleton, muted, ProgressBar } from "@/components/study-ui";
import { NeedsMaterial } from "@/components/study/first-material";
import { SectionTitle } from "@/components/study/section-title";
import { isUuid } from "@/lib/material/api";
import { BUCKET_LABELS, CAUSE_FINDING, CAUSE_LABELS, DIFFICULTY_NAMES, pct } from "@/lib/study/learner/labels";
import { CAUSES, MIN_TOPIC_ANSWERS, type Profile, type TopicView } from "@/lib/study/learner/profile";
import { courseProfile, recommendationsFor } from "@/lib/study/learner/queries";
import type { Recommendation } from "@/lib/study/learner/recommend";
import { TECHNIQUES, techniqueHref } from "@/lib/study/techniques";
import { sessionOrRedirect } from "../../session";
import { AdaptSwitches, BestTime, ForgetAll, TopicCorrection } from "./controls";

export const metadata: Metadata = { title: "Cómo aprendes · Estudiora" };

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Una conclusión con su evidencia y lo que cambia, o lo que falta para tenerla. */
function Row({ title, finding, effect, children }: { title: string; finding: ReactNode; effect?: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid gap-1 px-5 py-5 sm:grid-cols-[10.5rem_minmax(0,1fr)] sm:gap-6 sm:px-6">
      <dt className="font-bold">{title}</dt>
      <dd className="flex flex-col gap-1.5">
        {finding}
        {effect && <p className={muted}>{effect}</p>}
        {children}
      </dd>
    </div>
  );
}

const Strong = ({ children }: { children: ReactNode }) => <p className="text-lg font-semibold">{children}</p>;

function Findings({ p, adapt, bestTime }: { p: Profile; adapt: { intervals: boolean; practice: boolean; session: boolean }; bestTime: ReactNode }) {
  const m = p.memory.known ? p.memory.value : null;
  const causes = p.causes.known ? p.causes.value : null;
  const off = "Tienes apagado este ajuste, así que no cambia nada.";
  const pending = [
    p.memory.known ? null : { title: "Tu memoria", text: `Necesito ${count(p.memory.missing, "repaso más", "repasos más")} de tarjetas que vuelven cada dos días o más.` },
    p.causes.known ? null : { title: "Por qué fallas", text: `Cuando falles un ejercicio, toca qué pasó. Con ${count(p.causes.missing, "respuesta más", "respuestas más")} lo sabremos.` },
    p.calibration.known ? null : { title: "Lo que crees saber", text: `Antes de responder un ejercicio, marca si estás seguro o dudas. ${p.calibration.missing === 1 ? "Falta 1 respuesta segura" : `Faltan ${p.calibration.missing} respuestas seguras`}.` },
    p.level.known ? null : { title: "Dificultad", text: `Responde ${count(p.level.missing, "ejercicio más", "ejercicios más")}.` },
    p.time.known ? null : { title: "Tu mejor hora", text: `Necesito verte estudiar en dos momentos distintos del día, tres días cada uno. Faltan al menos ${count(p.time.missing, "respuesta", "respuestas")}.`, extra: bestTime },
    p.session.known ? null : { title: "Cuánto aguantas", text: `Necesito ${count(p.session.missing, "sesión más", "sesiones más")} de cinco minutos o más.` },
  ].filter((x) => x !== null);
  const known = p.memory.known || p.causes.known || p.calibration.known || p.level.known || p.time.known || p.session.known;
  return (
    <>
    {known && <dl className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700/70`}>
      {p.memory.known && <Row
        title="Tu memoria"
        finding={<>
              <Strong>{p.memory.value.factor <= 0.85 ? "Olvidas antes de lo normal en esta materia." : p.memory.value.factor >= 1.15 ? "Retienes más tiempo de lo normal en esta materia." : "Olvidas al ritmo normal en esta materia."}</Strong>
              <p>Recordaste {p.memory.value.recalled} de {p.memory.value.reviews} tarjetas cuando te tocaba repasarlas. Lo esperado es 9 de cada 10.</p>
            </>}
        effect={m && (!adapt.intervals ? off : Math.abs(m.factor - 1) < 0.05 ? "Tus fechas de repaso son las normales." : `Un repaso que tocaría en 10 días te toca en ${Math.round(m.factor * 10)}. En cada tema se ajusta por separado cuando hay datos.`)}
      />}
      {causes && <Row
        title="Por qué fallas"
        finding={<>
              <Strong>{causes.main ? CAUSE_FINDING[causes.main] : "Tus fallos tienen motivos variados."}</Strong>
              <p>{CAUSES.filter((c) => causes.counts[c] > 0).sort((a, b) => causes.counts[b] - causes.counts[a]).map((c) => `${CAUSE_LABELS[c]}: ${causes.counts[c]}`).join(". ")}.</p>
            </>}
        effect={causes.main && (adapt.practice ? "Con eso elegimos tus técnicas, y el tutor y los ejercicios nuevos lo tienen en cuenta." : off)}
      />}
      {p.calibration.known && <Row
        title="Lo que crees saber"
        finding={<>
              <Strong>{p.calibration.value.verdict === "confiado" ? "A veces estás seguro y no es así." : p.calibration.value.verdict === "inseguro" ? "Sabes más de lo que crees." : "Sabes bien lo que sabes."}</Strong>
              <p>
                {[
                  p.calibration.value.sure !== null && `Cuando dijiste estar seguro acertaste ${pct(p.calibration.value.sure)} (${count(p.calibration.value.sureCount, "respuesta", "respuestas")})`,
                  p.calibration.value.doubt !== null && `cuando dudabas, ${pct(p.calibration.value.doubt)} (${count(p.calibration.value.doubtCount, "respuesta", "respuestas")})`,
                ].filter(Boolean).join("; ").replace(/^c/, "C")}.
              </p>
            </>}
        effect={p.calibration.known && "Lo que fallas estando seguro sale primero en tu cuaderno de errores."}
      />}
      {p.level.known && <Row
        title="Dificultad"
        finding={<>
              <Strong>Ahora te conviene practicar en dificultad {DIFFICULTY_NAMES[p.level.value.difficulty]}.</Strong>
              <p>Aciertas {pct(p.level.value.accuracy)} en tus últimas {p.level.value.answers} respuestas de práctica.</p>
            </>}
        effect={p.level.known && (adapt.practice ? "Es la que usamos al generar ejercicios, salvo que elijas otra." : off)}
      />}
      {p.time.known && <Row
        title="Tu mejor hora"
        finding={<>
              <Strong>{p.time.value.best ? `${BUCKET_LABELS[p.time.value.best]} recuerdas mejor.` : "Rindes parecido a cualquier hora."}</Strong>
              <p>{p.time.value.buckets.map((b) => `${BUCKET_LABELS[b.bucket]}, ${pct(b.accuracy)} en ${b.answers} respuestas`).join(". ")}.</p>
            </>}
        effect={p.time.known && "Se compara cada respuesta con otras del mismo tipo, en todos tus cursos."}
      >
        {bestTime}
      </Row>}
      {p.session.known && <Row
        title="Cuánto aguantas"
        finding={<>
              <Strong>{p.session.value.dropsAfter ? `Después de ${p.session.value.dropsAfter} minutos empiezas a fallar más.` : "No vemos que falles más al final de tus sesiones."}</Strong>
              <p>Tus sesiones suelen durar {p.session.value.typical} minutos{p.session.value.secondsPerCard ? `, a unos ${p.session.value.secondsPerCard} segundos por tarjeta` : ""}.</p>
            </>}
        effect={p.session.known && p.session.value.dropsAfter !== null && p.session.value.secondsPerCard !== null && (adapt.session ? "Tus sesiones de repaso se cortan antes de ese punto." : off)}
      />}
    </dl>}
    {pending.length > 0 && (
      <section aria-labelledby="faltan" className="flex flex-col gap-3">
        <h4 id="faltan" className={known ? "mt-3 font-bold" : "sr-only"}>Lo que todavía no sabemos</h4>
        <ul className="flex flex-col gap-3 rounded-xl border-2 border-dashed border-zinc-300 p-5 sm:p-6 dark:border-zinc-600">
          {pending.map((x) => (
            <li key={x.title} className="grid gap-x-6 gap-y-1 sm:grid-cols-[10.5rem_minmax(0,1fr)]">
              <span className="font-bold">{x.title}</span>
              <div className={`flex flex-col gap-2 ${muted}`}><p>{x.text}</p>{"extra" in x && x.extra}</div>
            </li>
          ))}
        </ul>
      </section>
    )}
    </>
  );
}

const STATE: Record<TopicView["state"], string> = { flojo: "Te cuesta", en_camino: "En camino", dominado: "Lo dominas", sin_datos: "Faltan datos" };

function Topics({ topics, adapt }: { topics: TopicView[]; adapt: boolean }) {
  return (
    <ul className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700/70`}>
      {topics.map((t) => (
        <li key={t.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <p className="font-serif text-lg font-semibold">{t.name}</p>
            {t.measured !== null && <ProgressBar value={Math.round(t.measured * 100)} max={100} label={`Aciertos en ${t.name}`} />}
            <p className={`text-[0.95rem] ${muted}`}>
              {t.belief ? `Lo corregiste tú: ${t.belief === "flojo" ? "te cuesta" : "ya lo dominas"}. ` : `${STATE[t.state]}. `}
              {t.measured !== null
                ? `Aciertas ${pct(t.measured)} en ${t.answers} preguntas y tarjetas.`
                : `Llevas ${t.answers} de las ${MIN_TOPIC_ANSWERS} respuestas que hacen falta.`}
              {t.forgets === "rapido" && ` Se te olvida antes de lo normal${adapt ? ": lo verás más seguido" : ""}.`}
              {t.forgets === "lento" && ` Lo retienes bien${adapt ? ": lo verás menos" : ""}.`}
            </p>
          </div>
          <TopicCorrection key={`${t.belief}`} topicId={t.id} name={t.name} belief={t.belief} hasData={t.answers > 0} />
        </li>
      ))}
    </ul>
  );
}

function Advice({ courseId, recs }: { courseId: string; recs: Recommendation[] }) {
  const [first, ...rest] = recs;
  if (!first) return null;
  const t = TECHNIQUES[first.techniqueId];
  return (
    <section aria-labelledby="conviene" className={`${card} flex flex-col items-start gap-3 p-5 sm:p-8`}>
      <h3 id="conviene" className="text-2xl font-extrabold">{t.name}{first.topicName ? <> de <span className="font-serif">{first.topicName}</span></> : ""} es lo que más te conviene ahora</h3>
      <p className="max-w-prose text-lg">{first.why} {t.why}</p>
      <Link href={techniqueHref(courseId, first.techniqueId, first.topicId)} className={`${btnPrimary} mt-1`}>Empezar, {t.minutes} min</Link>
      {rest.length > 0 && (
        <p className={muted}>
          También te sirve{" "}
          {rest.map((r, i) => (
            <span key={r.techniqueId}>{i > 0 && " o "}<Link href={techniqueHref(courseId, r.techniqueId, r.topicId)} className={linkBtn}>{TECHNIQUES[r.techniqueId].name}</Link></span>
          ))}.
        </p>
      )}
    </section>
  );
}

async function Body({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  const sb = await sessionOrRedirect();
  const p = await courseProfile(sb, cursoId);
  if (!p) return <EmptyState title="No pudimos cargar lo que sabemos de ti">Recarga la página en un momento.</EmptyState>;
  const { profile, settings } = p;
  const recs = await recommendationsFor(sb, cursoId, p);
  const adapt = { intervals: settings.adapt_intervals, practice: settings.adapt_practice, session: settings.adapt_session };
  return (
    <div className="flex flex-col gap-10">
      <p className="max-w-prose">
        {profile.answers === 0
          ? "Sale solo de tus repasos, ejercicios y simulacros, sin usar IA. Estudia como siempre: esto se llena solo."
          : `Sale de ${count(profile.answers, "respuesta tuya", "respuestas tuyas")} en este curso${settings.learn_since ? ` desde el ${new Date(settings.learn_since).toLocaleDateString("es-PE", { timeZone: "America/Lima", day: "numeric", month: "long" })}` : ""}, sin usar IA. Si algo no es así, corrígelo: vale lo que digas tú.`}
      </p>
      <Advice courseId={cursoId} recs={recs} />
      <section aria-labelledby="sabemos" className="flex flex-col gap-3">
        <h3 id="sabemos" className="text-xl font-bold">{profile.answers === 0 ? "Qué vamos a aprender de ti" : "Lo que la app aprendió de ti"}</h3>
        <Findings p={profile} adapt={adapt} bestTime={<BestTime key={settings.best_time ?? ""} value={settings.best_time} />} />
      </section>
      {profile.topics.length > 0 && <section aria-labelledby="temas" className="flex flex-col gap-3">
        <h3 id="temas" className="text-xl font-bold">Tema por tema</h3>
        <Topics topics={profile.topics} adapt={settings.adapt_intervals} />
      </section>}
      <section aria-labelledby="cambia" className="flex flex-col gap-3">
        <h3 id="cambia" className="text-xl font-bold">Qué puede ajustar la app por ti</h3>
        <AdaptSwitches key={JSON.stringify(settings)} settings={settings} />
      </section>
      {profile.answers > 0 && <section aria-labelledby="borrar" className="flex flex-col gap-3 border-t border-zinc-300 pt-7 dark:border-zinc-700">
        <h3 id="borrar" className="text-xl font-bold">Empezar de cero</h3>
        <p className={`max-w-prose ${muted}`}>En la app nadie más ve este perfil. Puedes borrarlo cuando quieras.</p>
        <ForgetAll />
      </section>}
    </div>
  );
}

async function Gate({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  await sessionOrRedirect();
  return <NeedsMaterial section="perfil" courseId={cursoId}><Body params={params} /></NeedsMaterial>;
}

async function Title({ params }: { params: Promise<{ cursoId: string }> }) {
  return <SectionTitle courseId={(await params).cursoId} pair="progreso" at="perfil" />;
}

export default function Page(props: PageProps<"/estudio/[cursoId]/perfil">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-5">
      <Suspense fallback={<ListSkeleton label="Calculando tu perfil…" />}>
        <Title params={props.params} />
        <Gate params={props.params} />
      </Suspense>
    </section>
  );
}
