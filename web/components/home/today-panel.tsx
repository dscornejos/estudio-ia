import Link from "next/link";
import { btnPrimary, card, ProgressBar } from "@/components/study-ui";
import type { Activity, TodayAction } from "@/lib/study/today";

/** Portada del día: un solo botón para empezar, la meta de hoy y la racha, sin reproches. */
export function TodayPanel({ action, activity, goal }: { action: TodayAction; activity: Activity; goal: number }) {
  const { today, streak, week } = activity;
  return (
    <section aria-labelledby="hoy" className={`${card} animate-fade-up relative overflow-hidden p-5 sm:p-6`}>
      <div aria-hidden="true" className="bg-aurora absolute inset-x-0 top-0 h-1" />
      <p className="text-sm font-semibold text-violet-700 dark:text-violet-300">Qué toca hoy</p>
      <h2 id="hoy" className="mt-1 text-xl font-semibold tracking-tight">{action.title}</h2>
      <p className="mt-1 text-zinc-600 dark:text-zinc-400">{action.why}</p>
      <Link href={action.href} className={`${btnPrimary} mt-4 block text-center sm:inline-block sm:px-8`}>{action.cta}</Link>
      <div className="mt-5 flex flex-col gap-4 border-t border-zinc-200 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
        <div className="flex-1 sm:max-w-xs">
          {goal > 0 ? (
            <>
              <p className="mb-1.5 text-sm">
                {today >= goal ? "Meta de hoy cumplida ✨" : `Hoy: ${today} de ${goal} tarjetas`}
              </p>
              <ProgressBar value={Math.min(today, goal)} max={goal} label="Meta de hoy" />
            </>
          ) : (
            <p className="text-sm">{today > 0 ? `Hoy repasaste ${today}.` : "Hoy no hay repasos pendientes."}</p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <ul aria-hidden="true" className="flex gap-1.5">
            {week.map((d) => (
              <li key={d.key} className="flex flex-col items-center gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                <span className={`h-3.5 w-3.5 rounded-full ${d.active ? "bg-aurora" : "border border-zinc-300 dark:border-zinc-700"}`} />
                {d.initial}
              </li>
            ))}
          </ul>
          <p className="text-sm">
            {streak > 1 ? `${streak} días seguidos` : streak === 1 ? "1 día de racha" : "Empieza tu racha cuando quieras"}
            <span className="sr-only">. Repasaste {week.filter((d) => d.active).length} de los últimos 7 días.</span>
          </p>
        </div>
      </div>
    </section>
  );
}
