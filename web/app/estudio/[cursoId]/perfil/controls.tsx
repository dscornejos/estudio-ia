"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/material/confirm-dialog";
import { btnDanger, field, muted } from "@/components/styles";
import { BUCKET_LABELS } from "@/lib/study/learner/labels";
import { BUCKETS, type Bucket } from "@/lib/study/learner/profile";
import type { LearnerSettings } from "@/lib/study/learner/queries";
import { correctTopic, forgetAll, saveSettings, type ActionResult } from "./actions";

const select = `${field} w-auto min-w-0 max-w-full`;

/** Guarda al elegir, muestra el valor nuevo al instante y vuelve al anterior si falla. */
function useSave<T>(initial: T) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = (next: T, run: () => Promise<ActionResult>) => {
    const before = value;
    setValue(next);
    setError("");
    start(async () => {
      const r = await run().catch((): ActionResult => ({ error: "Sin conexión. El cambio no se guardó." }));
      if (r.error) {
        setValue(before);
        setError(r.error);
      }
    });
  };
  return { value, error, pending, save };
}

const Failure = ({ children }: { children: string }) => (children ? <p role="alert" className="basis-full text-sm text-red-800 dark:text-red-300">{children}</p> : null);

type Choice = "medido" | "flojo" | "dominado" | "cero";

/** Corregir lo que la app cree de un tema. */
export function TopicCorrection({ topicId, name, belief, hasData }: { topicId: string; name: string; belief: "flojo" | "dominado" | null; hasData: boolean }) {
  const { value, error, pending, save } = useSave<Choice>(belief ?? "medido");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label={`Corregir ${name}`}
        value={value}
        disabled={pending}
        onChange={(e) => {
          const choice = e.target.value as Choice;
          save(choice === "cero" ? "medido" : choice, () => correctTopic({ topicId, choice }));
        }}
        className={select}
      >
        <option value="medido">Según mis respuestas</option>
        <option value="flojo">Me cuesta</option>
        <option value="dominado">Ya lo domino</option>
        {hasData && <option value="cero">Empezar de cero</option>}
      </select>
      <Failure>{error}</Failure>
    </div>
  );
}

/** Mejor momento del día: el medido o el que diga la persona. */
export function BestTime({ value: initial }: { value: Bucket | null }) {
  const { value, error, pending, save } = useSave<Bucket | "">(initial ?? "");
  return (
    <label className="mt-2 flex flex-wrap items-center gap-2">
      Rindo mejor
      <select
        value={value}
        disabled={pending}
        onChange={(e) => {
          const v = e.target.value as Bucket | "";
          save(v, () => saveSettings({ best_time: v || null }));
        }}
        className={select}
      >
        <option value="">Según mis respuestas</option>
        {BUCKETS.map((b) => <option key={b} value={b}>{BUCKET_LABELS[b]}</option>)}
      </select>
      <Failure>{error}</Failure>
    </label>
  );
}

const SWITCHES = [
  { key: "adapt_intervals", title: "Las fechas de repaso", detail: "Acerca lo que olvidas pronto, aleja lo que retienes y trae todo antes del examen. Apagado, usa el calendario normal." },
  { key: "adapt_session", title: "Qué toca hoy y tu semana", detail: "Elige el orden de las tarjetas, el tamaño de la sesión y el tema de cada día." },
  { key: "adapt_practice", title: "Las técnicas y la dificultad", detail: "Recomienda cómo practicar, ajusta la dificultad y le dice a la IA cómo sueles fallar, sin enviarle tus datos ni tus cifras." },
] as const;

export function AdaptSwitches({ settings }: { settings: LearnerSettings }) {
  return (
    <ul className="flex flex-col gap-4">
      {SWITCHES.map((s) => <Switch key={s.key} name={s.key} title={s.title} detail={s.detail} on={settings[s.key]} />)}
    </ul>
  );
}

function Switch({ name, title, detail, on }: { name: (typeof SWITCHES)[number]["key"]; title: string; detail: string; on: boolean }) {
  const { value, error, pending, save } = useSave(on);
  return (
    <li>
      <label className="flex cursor-pointer items-start gap-3 py-1">
        <input type="checkbox" checked={value} disabled={pending} onChange={(e) => save(e.target.checked, () => saveSettings({ [name]: e.target.checked }))} className="mt-1 size-5 shrink-0 accent-blue-700 dark:accent-blue-400" />
        <span>
          <span className="block font-semibold">{title}</span>
          <span className={muted}>{detail}</span>
        </span>
      </label>
      <Failure>{error}</Failure>
    </li>
  );
}

export function ForgetAll() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  const [busy, start] = useTransition();
  return (
    <div className="flex flex-col items-start gap-2">
      <button type="button" className={btnDanger} onClick={() => { setError(null); setOpen(true); }}>Borrar lo aprendido</button>
      {cleared && <p role="status">Listo. La app empieza a conocerte de cero desde ahora.</p>}
      <ConfirmDialog
        open={open}
        title="¿Borrar lo que aprendió de ti?"
        confirmLabel="Borrar"
        busy={busy}
        error={error}
        onCancel={() => setOpen(false)}
        onConfirm={() =>
          start(async () => {
            const r = await forgetAll().catch((): ActionResult => ({ error: "Sin conexión. No se borró nada." }));
            if (r.error) return setError(r.error);
            setOpen(false);
            setCleared(true);
          })
        }
      >
        Vale para todos tus cursos y no se puede deshacer. Se borran tus correcciones, los motivos de tus fallos y qué tan seguro estabas. Tus tarjetas, sus fechas y tus resultados siguen igual.
      </ConfirmDialog>
    </div>
  );
}
