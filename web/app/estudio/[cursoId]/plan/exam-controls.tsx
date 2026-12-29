"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { api } from "@/components/material/api";
import { btnPrimary, btnSecondary, card, field, linkBtn, muted } from "@/components/styles";
import { MINUTE_OPTIONS } from "@/lib/study/exam/path";
import { closeExam, saveStudyTime, type ActionResult } from "./actions";

const DAYS = [["L", "Lunes"], ["M", "Martes"], ["X", "Miércoles"], ["J", "Jueves"], ["V", "Viernes"], ["S", "Sábado"], ["D", "Domingo"]] as const;
const minutesLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`);
const chip = "flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-[0.625rem] border border-zinc-400 bg-surface px-3 font-semibold transition-colors has-checked:border-blue-700 has-checked:bg-blue-700 has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-500 dark:border-zinc-500 dark:has-checked:border-blue-400 dark:has-checked:bg-blue-400 dark:has-checked:text-zinc-950";

function useAction() {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>, after?: () => void) => {
    setError("");
    start(async () => {
      const r = await fn().catch((): ActionResult => ({ error: "Sin conexión. El cambio no se guardó." }));
      if (r.error) setError(r.error);
      else after?.();
    });
  };
  return { error, pending, run };
}
const Failure = ({ children }: { children: string }) => (children ? <p role="alert" className="text-red-800 dark:text-red-300">{children}</p> : null);

/** Tiempo al día y días de estudio: de aquí sale cuánto cabe en el camino. */
export function StudyTime({ courseId, minutes, days }: { courseId: string; minutes: number; days: number[] }) {
  const [editing, setEditing] = useState(false);
  const { error, pending, run } = useAction();
  const options = [...new Set([...MINUTE_OPTIONS, minutes])].sort((a, b) => a - b);
  const which = days.length === 7 ? "todos los días" : days.length === 5 && !days.includes(6) && !days.includes(7) ? "de lunes a viernes" : days.map((d) => DAYS[d - 1][1].toLowerCase()).join(", ");
  if (!editing) {
    return (
      <p className={muted}>
        Cuentas con {minutesLabel(minutes)} al día, {which}.{" "}
        <button type="button" className={`${linkBtn} py-2`} onClick={() => setEditing(true)}>Cambiar mi tiempo</button>
      </p>
    );
  }
  return (
    <form
      className={`${card} flex flex-col gap-5 p-5`}
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() => saveStudyTime({ courseId, minutes: Number(f.get("minutes")), days: f.getAll("day").map(Number) }), () => setEditing(false));
      }}
    >
      <fieldset>
        <legend className="mb-2 font-semibold">Tiempo al día para este curso</legend>
        <div className="flex flex-wrap gap-2">
          {options.map((m) => <label key={m} className={chip}><input type="radio" name="minutes" value={m} defaultChecked={m === minutes} className="sr-only" />{minutesLabel(m)}</label>)}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-semibold">Días que estudias</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map(([short, name], i) => <label key={name} className={chip}><input type="checkbox" name="day" value={i + 1} defaultChecked={days.includes(i + 1)} aria-label={name} className="sr-only" /><span aria-hidden="true">{short}</span></label>)}
        </div>
      </fieldset>
      <Failure>{error}</Failure>
      <div className="flex gap-2">
        <button type="submit" className={btnPrimary} disabled={pending}>{pending ? "Guardando…" : "Guardar"}</button>
        <button type="button" className={btnSecondary} disabled={pending} onClick={() => setEditing(false)}>Cancelar</button>
      </div>
    </form>
  );
}

/** Aceptar de un toque el tiempo que haría falta. */
export function UseMinutes({ courseId, minutes, days }: { courseId: string; minutes: number; days: number[] }) {
  const { error, pending, run } = useAction();
  return (
    <>
      <button type="button" className={btnSecondary} disabled={pending} onClick={() => run(() => saveStudyTime({ courseId, minutes, days }))}>
        {pending ? "Guardando…" : `Estudiar ${minutesLabel(minutes)} al día`}
      </button>
      <Failure>{error}</Failure>
    </>
  );
}

const FEELINGS = [["mejor", "Mejor de lo que esperaba"], ["esperado", "Como esperaba"], ["peor", "Peor de lo que esperaba"]] as const;

/** Cierre después del examen: cómo fue y qué costó. */
export function CloseExam({ courseId, topics }: { courseId: string; topics: { id: string; name: string }[] }) {
  const router = useRouter();
  const id = useId();
  const [local, setLocal] = useState("");
  const { error, pending, run } = useAction();
  const skip = async (): Promise<ActionResult> => {
    await api(`/api/courses/${courseId}`, { method: "PATCH", body: JSON.stringify({ exam_date: null }) });
    router.refresh();
    return {};
  };
  return (
    <form
      className="flex flex-col gap-6"
      noValidate
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const num = (k: string) => {
          const raw = String(f.get(k) ?? "").trim().replace(",", ".");
          return raw === "" ? null : Number(raw);
        };
        const feeling = f.get("feeling") as (typeof FEELINGS)[number][0] | null;
        const [score, max] = [num("score"), num("max")];
        if (!feeling) return setLocal("Elige cómo te fue.");
        if (score !== null && (!Number.isFinite(score) || score < 0 || max === null || !(max > 0) || score > max)) return setLocal("Revisa la nota: va de 0 al máximo que escribas.");
        setLocal("");
        run(() => closeExam({ courseId, feeling, score, max, note: String(f.get("note") ?? ""), hard: f.getAll("hard").map(String) }));
      }}
    >
      <fieldset>
        <legend className="mb-2 font-semibold">¿Cómo te fue?</legend>
        <div className="flex flex-wrap gap-2">
          {FEELINGS.map(([v, label]) => <label key={v} className={chip}><input type="radio" name="feeling" value={v} className="sr-only" />{label}</label>)}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-semibold">Nota, si ya la sabes</legend>
        <div className="flex items-center gap-2">
          <input name="score" inputMode="decimal" aria-label="Tu nota" autoComplete="off" maxLength={7} className={`${field} w-24`} />
          <span>de</span>
          <input name="max" inputMode="decimal" aria-label="Nota máxima" autoComplete="off" maxLength={7} defaultValue="20" className={`${field} w-24`} />
        </div>
      </fieldset>
      {topics.length > 0 && (
        <fieldset>
          <legend className="font-semibold">¿Qué temas te costaron?</legend>
          <p className={`mb-2 ${muted}`}>Quedan marcados como flojos: saldrán más en tus próximas sesiones. Lo puedes cambiar en Cómo aprendes.</p>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {topics.map((t) => (
              <li key={t.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5 font-serif">
                  <input type="checkbox" name="hard" value={t.id} className="size-5 shrink-0 accent-blue-700 dark:accent-blue-400" />
                  {t.name}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-n`} className="font-semibold">Algo que quieras recordar para el próximo</label>
        <textarea id={`${id}-n`} name="note" rows={3} maxLength={1000} className={field} />
      </div>
      <Failure>{local || error}</Failure>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="submit" className={btnPrimary} disabled={pending}>{pending ? "Guardando…" : "Guardar"}</button>
        <button type="button" className={`${linkBtn} py-2`} disabled={pending} onClick={() => run(skip)}>No registrarlo y quitar la fecha</button>
      </div>
    </form>
  );
}
