import Link from "next/link";
import type { ReactNode } from "react";
import { card, linkBtn, muted, warning } from "@/components/styles";
import { isUuid } from "@/lib/material/api";
import { laterWeeks, type ExamPath, type PathDay, type PathTask } from "@/lib/study/exam/path";
import type { ExamResult, LoadedPath } from "@/lib/study/exam/queries";
import { examLabel } from "@/lib/study/suggestions";
import { ExamDate } from "../exam-date";
import { CloseExam, StudyTime, UseMinutes } from "./exam-controls";
import { planData } from "./exam-data";

const LIST_DAYS = 7;
/** Los días que van uno a uno; si solo sobra el del examen, también entra. */
const shownDays = (path: ExamPath) => (path.days.length <= LIST_DAYS + 1 ? path.days.length : LIST_DAYS);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const fmt = (n: number, o: Intl.DateTimeFormatOptions) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("es-PE", { timeZone: "America/Lima", ...o });
const upper = (s: string) => s[0].toLocaleUpperCase("es") + s.slice(1);
const dayName = (n: number) => (n === 1 ? "Mañana" : upper(fmt(n, { weekday: "long" })));
const shortDate = (n: number) => fmt(n, { day: "numeric", month: "short" }).replace(".", "");
const longDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("es-PE", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const list = (names: string[], max = 4) => (names.length <= max ? new Intl.ListFormat("es").format(names) : `${names.slice(0, max).join(", ")} y ${names.length - max} más`);

/** El camino de un vistazo: un punto por día, los simulacros y la llegada. La lista de abajo dice lo mismo. */
function Trail({ days }: { days: PathDay[] }) {
  if (days.length < 3 || days.length > 45) return null;
  return (
    <ol aria-hidden="true" className="relative flex items-center justify-between before:absolute before:inset-x-1 before:h-0.5 before:bg-zinc-300 dark:before:bg-zinc-600">
      {days.map((d) => {
        const mock = d.tasks.some((t) => t.kind === "simulacro");
        const look = d.kind === "examen" ? "size-4 bg-franja" : d.inDays === 0 ? "size-4 border-3 border-blue-700 bg-surface dark:border-blue-400" : mock ? "size-3 rotate-45 rounded-[2px]! bg-amber-500" : d.kind === "estudio" ? "size-2 bg-blue-600 dark:bg-blue-400" : "size-1.5 bg-zinc-400 dark:bg-zinc-500";
        return <li key={d.inDays} className={`relative shrink-0 rounded-full ${look}`} />;
      })}
    </ol>
  );
}

function Verdict({ courseId, path, settings }: { courseId: string; path: ExamPath; settings: LoadedPath["settings"] }) {
  const study = path.days.filter((d) => d.kind === "estudio").length;
  if (path.total === 0 || path.days.length <= 2) return null;
  const s = path.suggest;
  const offer = s && (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <UseMinutes courseId={courseId} minutes={s.minutes} days={settings.days} />
      <span>{s.verdict === "completo" ? "alcanza para verlo todo dos veces." : "alcanza para verlo todo una vez."}</span>
    </div>
  );
  if (study === 0) return <p className={warning}>Ninguno de los días que elegiste cae antes del examen. Cambia tus días y armamos el camino.</p>;
  if (path.verdict === "no_alcanza") {
    return (
      <div className={warning}>
        <p><strong>No entra todo en el tiempo que queda.</strong> Van primero los temas con más material tuyo. Fuera por ahora: {list(path.left)}.</p>
        {offer}
      </div>
    );
  }
  if (path.verdict === "una_vez") {
    return (
      <div>
        <p className="max-w-prose">Te alcanza para ver todos los temas una vez y volver a los que más te cuesten si avanzas antes.</p>
        {offer}
      </div>
    );
  }
  return <p className="max-w-prose">{path.covered === path.total ? "Ya pasaste por todos los temas. Lo que queda es afianzarlos." : `Vas por ${path.covered} de ${path.total} temas y el resto cabe con tiempo para volver a cada uno.`}</p>;
}

function Row({ done, href, title, detail, minutes, serif }: { done: boolean; href: string; title: string; detail: string; minutes: number; serif?: boolean }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 dark:hover:bg-zinc-800">
        <span aria-hidden="true" className={`flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${done ? "border-blue-700 bg-blue-700 text-white dark:border-blue-400 dark:bg-blue-400 dark:text-zinc-950" : "border-zinc-400 dark:border-zinc-500"}`}>{done && "✓"}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`${serif ? "font-serif text-lg leading-snug font-semibold" : "font-bold"} ${done ? muted : ""}`}>{title}{done && <span className="sr-only">, hecho</span>}</span>
          <span className={muted}>{done ? "Hecho" : detail}</span>
        </span>
        {!done && <span className={`text-sm whitespace-nowrap tabular-nums ${muted}`}>{minutes} min</span>}
      </Link>
    </li>
  );
}

function Today({ courseId, day, due, hasCards, activity }: { courseId: string; day: PathDay; due: number; hasCards: boolean; activity: LoadedPath["activity"] }) {
  const reviews = hasCards && day.kind !== "examen";
  const done = day.tasks.every((t) => t.done) && (!reviews || due === 0);
  const nothing = !reviews && day.tasks.length === 0;
  return (
    <div className="flex flex-col gap-3">
      <h4 className="text-lg font-bold">{day.kind === "descanso" ? "Hoy descansas" : done && !nothing ? "Listo por hoy" : "Hoy"}</h4>
      {day.kind === "vispera" && <p className={muted}>Mañana es el examen: nada nuevo hoy. Un repaso corto y a dormir bien.</p>}
      {day.kind === "examen" && <p className={muted}>Nada nuevo hoy. Si te calma, un repaso corto de lo menos firme.</p>}
      {day.kind === "descanso" && reviews && <p className={muted}>Si puedes, deja al menos tus tarjetas al día: son pocos minutos.</p>}
      {!nothing && (
        <ol className={`${card} divide-y divide-zinc-200 overflow-hidden dark:divide-zinc-700/70`}>
          {reviews && <Row done={due === 0} href={`/estudio/${courseId}/flashcards`} title={due === 0 ? "Tarjetas al día" : `Repasa ${count(due, "tarjeta", "tarjetas")}`} detail="Primero lo que estás por olvidar" minutes={Math.max(1, Math.round(due / 3))} />}
          {day.tasks.map((t) => {
            const a = activity(t);
            return <Row key={t.kind === "tema" ? t.topicId : t.kind} done={t.done} href={a.href} title={a.title} detail={a.detail} minutes={t.minutes} serif={t.kind === "tema"} />;
          })}
        </ol>
      )}
    </div>
  );
}

const taskName = (t: PathTask): ReactNode => (t.kind === "tema" ? <span className="font-serif">{t.name}</span> : t.kind === "simulacro" ? <strong>Simulacro con tiempo</strong> : "Repaso exprés");

function NextDays({ days, reviews }: { days: PathDay[]; reviews: Map<number, number> }) {
  if (days.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <h4 className="text-lg font-bold">Lo que viene</h4>
      <ol className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700/70`}>
        {days.map((d) => {
          const n = reviews.get(d.inDays) ?? 0;
          return (
            <li key={d.inDays} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-3.5">
              <span className="w-32"><span className="font-bold">{dayName(d.inDays)}</span> <span className={`text-sm ${muted}`}>{shortDate(d.inDays)}</span></span>
              <span className="min-w-0 flex-1 basis-56">
                {d.kind === "examen" ? <strong>Tu examen</strong>
                  : d.kind === "vispera" ? "Repaso corto y descanso"
                  : d.tasks.length === 0 ? <span className={muted}>{d.kind === "descanso" ? "Descanso" : "Solo tus tarjetas"}</span>
                  : <ul>{d.tasks.map((t) => <li key={t.kind === "tema" ? t.topicId : t.kind}>{taskName(t)}</li>)}</ul>}
              </span>
              {d.kind !== "examen" && n > 0 && <span className={`text-sm tabular-nums ${muted}`}>{count(n, "repaso", "repasos")}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Later({ path }: { path: ExamPath }) {
  const weeks = laterWeeks(path.days, LIST_DAYS);
  if (path.days.length <= shownDays(path)) return null;
  const exam = path.days.length - 1;
  return (
    <details>
      <summary className={`${linkBtn} w-fit py-2`}>Ver el resto hasta el examen</summary>
      <ol className="mt-3 flex flex-col gap-3">
        {weeks.map((w) => (
          <li key={w.from} className="flex flex-col sm:flex-row sm:gap-4">
            <span className="w-40 shrink-0 font-bold">{w.from === w.to ? upper(shortDate(w.from)) : `${shortDate(w.from)} a ${shortDate(w.to)}`}</span>
            <span className={muted}>
              {[w.topics.length > 0 && list(w.topics, 5), w.mocks > 0 && count(w.mocks, "simulacro", "simulacros")].filter(Boolean).join(". ") || "Solo tus tarjetas"}
            </span>
          </li>
        ))}
        <li className="flex flex-col sm:flex-row sm:gap-4"><span className="w-40 shrink-0 font-bold">{shortDate(exam - 1)} a {shortDate(exam)}</span><span className={muted}>Repaso corto, descanso y examen</span></li>
      </ol>
      <p className={`mt-3 max-w-prose ${muted}`}>Es una previsión: cambia cada día con lo que avances y con los temas que te cuesten.</p>
    </details>
  );
}

const FEELING: Record<ExamResult["feeling"], string> = { mejor: "Te fue mejor de lo que esperabas", esperado: "Te fue como esperabas", peor: "Te fue peor de lo que esperabas" };

function Closed({ courseId, result }: { courseId: string; result: ExamResult }) {
  return (
    <section aria-labelledby="examen" className="flex flex-col items-start gap-3">
      <h3 id="examen" className="text-xl font-bold">Examen terminado</h3>
      <p className="max-w-prose">
        {FEELING[result.feeling]}{result.score !== null && `: ${result.score} de ${result.max_score}`}.{" "}
        {result.hard_topics.length > 0
          ? `Lo que te costó (${list(result.hard_topics)}) saldrá más en tus próximas sesiones.`
          : "Tus tarjetas siguen con su calendario normal, para que no se te olvide lo aprendido."}
      </p>
      {result.note && <p className="max-w-prose border-l-3 border-zinc-300 pl-4 whitespace-pre-line dark:border-zinc-600">{result.note}</p>}
      <div className={muted}>
        <p>¿Hay otro examen de este curso? Pon la fecha y armamos el camino.</p>
        <ExamDate courseId={courseId} date={null} days={null} />
      </div>
    </section>
  );
}

function Past({ results }: { results: ExamResult[] }) {
  if (results.length === 0) return null;
  return (
    <details>
      <summary className={`${linkBtn} w-fit py-2`}>{results.length === 1 ? "Tu examen anterior" : "Tus exámenes anteriores"}</summary>
      <ul className="mt-3 flex flex-col gap-3">
        {results.map((r) => (
          <li key={r.exam_date} className="max-w-prose">
            <strong>{upper(longDate(r.exam_date))}</strong>. {FEELING[r.feeling]}{r.score !== null && `: ${r.score} de ${r.max_score}`}.
            {r.hard_topics.length > 0 && ` Te costó ${list(r.hard_topics)}.`}
            {r.note && <span className={`block whitespace-pre-line ${muted}`}>{r.note}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** El examen dentro del plan: camino hasta la fecha, cierre cuando pasa e invitación a ponerla si no hay. */
export async function ExamSection({ courseId }: { courseId: string }) {
  if (!isUuid(courseId)) return null;
  const { sb, date, days, closed, results, profile, progress, loaded } = await planData(courseId);
  // Sin poder leer los cierres no se pregunta por un examen que quizá ya se registró.
  if (!results || "error" in progress) return null;
  const last = date ? results.find((r) => r.exam_date === date) : undefined;
  if (closed && last) return <Closed courseId={courseId} result={last} />;

  if (date && days === null) {
    const topics = await sb.from("topics").select("id, name").eq("course_id", courseId).order("position").limit(100);
    return (
      <section aria-labelledby="examen" className="flex flex-col gap-4">
        <div>
          <h3 id="examen" className="text-xl font-bold">Tu examen fue el {longDate(date)}</h3>
          <p className={muted}>Dos minutos para cerrarlo: lo que nos cuentes decide qué repasas desde ahora.</p>
        </div>
        <div className={`${card} p-5 sm:p-8`}><CloseExam courseId={courseId} topics={topics.data ?? []} /></div>
      </section>
    );
  }

  if (days === null) {
    if (progress.totals.cards === 0 || !profile?.settings.adapt_session) return null;
    return (
      <section aria-labelledby="examen" className="flex flex-col gap-1">
        <h3 id="examen" className="text-xl font-bold">¿Tienes un examen?</h3>
        <p className={`max-w-prose ${muted}`}>Con la fecha repartimos tus temas, repasos y simulacros en los días que quedan.</p>
        <ExamDate courseId={courseId} date={null} days={null} />
        <Past results={results} />
      </section>
    );
  }

  const topics = days === 0 ? ((await sb.from("topics").select("id, name").eq("course_id", courseId).order("position").limit(100)).data ?? []) : [];
  const close = days === 0 && (
    <details>
      <summary className={`${linkBtn} w-fit py-2`}>Ya lo di</summary>
      <div className={`${card} mt-3 p-5 sm:p-8`}><CloseExam courseId={courseId} topics={topics} /></div>
    </details>
  );
  if (!loaded || !date) {
    const off = profile && !profile.settings.adapt_session;
    return (
      <section aria-labelledby="examen" className="flex flex-col gap-1">
        <h3 id="examen" className="text-xl font-bold">{examLabel(days)}</h3>
        <p className={`max-w-prose ${muted}`}>
          {off ? <>Tienes apagado «qué toca hoy y tu semana», así que no armamos el camino. <Link href={`/estudio/${courseId}/perfil`} className={linkBtn}>Encenderlo en Cómo aprendes</Link></> : "No pudimos armar tu camino. Recarga la página en un momento."}
        </p>
        {close}
      </section>
    );
  }
  const { path, settings, activity } = loaded;
  const reviews = new Map(progress.upcoming.map((u) => [u.in_days, u.count]));
  const unseen = progress.totals.waiting;
  // Las nuevas entran después de los repasos: se cuenta con que ocupen unos dos tercios de la meta.
  const tooMany = days >= 2 && unseen > (days - 1) * progress.daily * 0.65;
  if (path.total === 0 && progress.totals.cards === 0) {
    return (
      <section aria-labelledby="examen">
        <h3 id="examen" className="text-xl font-bold">{examLabel(days)}</h3>
        <p className={muted}>Cuando el curso tenga tarjetas o ejercicios, aquí verás qué estudiar cada día.</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="examen" className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div>
          <h3 id="examen" className="text-2xl font-extrabold sm:text-3xl">{examLabel(days)}</h3>
          <p className={muted}>{upper(longDate(date))}</p>
        </div>
        <Trail days={path.days} />
        {path.missed > 0 && days >= 2 && (
          <p className="max-w-prose">
            {path.missed === 1 ? "Se te pasó un día de estudio." : `Se te pasaron ${path.missed} días de estudio.`} Lo pendiente ya está repartido en los que quedan: empieza por lo de hoy.
          </p>
        )}
        <Verdict courseId={courseId} path={path} settings={settings} />
      </div>

      <Today courseId={courseId} day={path.days[0]} due={progress.totals.due} hasCards={progress.totals.cards > 0} activity={activity} />
      {close}
      <NextDays days={path.days.slice(1, shownDays(path))} reviews={reviews} />
      <Later path={path} />

      <div className="flex flex-col gap-2">
        {days >= 2 && <StudyTime courseId={courseId} minutes={settings.minutes} days={settings.days} />}
        {tooMany && (
          <p className={`max-w-prose ${muted}`}>
            Te quedan {unseen} tarjetas sin ver y, con {progress.daily} al día, es probable que no pasen todas antes del examen.{" "}
            <Link href="/cuenta#preferencias" className={linkBtn}>Cambiar mi meta diaria</Link>
          </p>
        )}
        {path.empty.length > 0 && days >= 2 && <p className={`max-w-prose ${muted}`}>Sin tarjetas ni ejercicios suficientes para entrar en el camino: {list(path.empty)}.</p>}
        <Past results={results} />
      </div>
    </section>
  );
}
