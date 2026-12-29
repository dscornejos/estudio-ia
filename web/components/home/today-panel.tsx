import Link from "next/link";
import { Aurora } from "@/components/aurora";
import type { Activity, TodayAction } from "@/lib/study/today";

/**
 * Portada del día: un solo botón para empezar y la aurora de la semana, que crece con cada día
 * estudiado. Sin reproches: un día en blanco solo queda sin luz.
 */
export function TodayPanel({ action, activity, goal }: { action: TodayAction; activity: Activity; goal: number }) {
  const { today, streak, week } = activity;
  const top = Math.max(20, ...week.map((d) => d.count));
  const days = week.filter((d) => d.active).length;
  return (
    <section aria-labelledby="hoy" className={`relative isolate -mx-4 overflow-hidden bg-linear-to-b from-noche to-noche-alta text-white sm:mx-0 sm:rounded-2xl lg:grid lg:grid-cols-2 ${days > 0 ? "lg:min-h-80" : ""}`}>
      <div className="px-5 pt-6 pb-5 sm:px-8 sm:pt-8 lg:pb-8">
        <h2 id="hoy" className="text-[1.75rem] leading-[1.12] font-extrabold sm:text-4xl">{action.title}</h2>
        <p className="mt-3 max-w-sm text-[#c4dbe2]">{action.why}</p>
        <Link
          href={action.href}
          className="mt-6 flex min-h-12 items-center justify-center rounded-[0.625rem] bg-boreal px-7 text-lg font-bold text-zinc-950 transition-colors hover:bg-blue-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:translate-y-px sm:inline-flex"
        >
          {action.cta}
        </Link>
        {action.next && (
          <p className="mt-4 text-[0.95rem] text-[#c4dbe2]">
            Después: <Link href={action.next.href} className="rounded-sm font-semibold text-white underline decoration-white/40 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{action.next.label}</Link>
          </p>
        )}
        <p className="mt-5 text-[0.95rem] text-[#c4dbe2]">
          {goal > 0 ? (
            today >= goal ? `Meta de hoy cumplida: ${today} tarjetas.` : <>Hoy llevas <strong className="text-white">{today} de {goal}</strong> tarjetas.</>
          ) : today > 0 ? (
            `Hoy repasaste ${today}.`
          ) : (
            "Hoy no hay repasos pendientes."
          )}{" "}
          {streak > 1 ? `Vas ${streak} días seguidos.` : streak === 1 ? "Ya tienes 1 día de racha." : "Cada día que estudias enciende una luz."}
          <span className="sr-only"> Repasaste {days} de los últimos 7 días.</span>
        </p>
      </div>
      <div aria-hidden="true" className="flex flex-col justify-end">
        <Aurora id="cielo-hoy" values={week.map((d) => d.count / top)} className={`w-full ${days > 0 ? "h-36 sm:h-44 lg:h-[15.5rem]" : "h-10 lg:h-full"}`} />
        <ul className="grid grid-cols-7 bg-[#081f2e] py-2.5 text-center text-sm font-semibold">
          {week.map((d, i) => (
            <li key={d.key} className={i === 6 ? "text-boreal" : d.active ? "text-white" : "text-[#7f9ba8]"}>{i === 6 ? "Hoy" : d.initial}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
