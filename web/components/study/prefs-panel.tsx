"use client";

import { useStudyPrefs } from "@/components/study/use-prefs";
import type { StudyPrefs } from "@/lib/study/prefs";

const SIZES: { value: StudyPrefs["sessionSize"]; label: string }[] = [
  { value: 10, label: "10" },
  { value: 20, label: "20" },
  { value: 50, label: "50" },
  { value: 0, label: "Todas" },
];

/** Preferencias del estudiante: tamaño de sesión, fuente visible y letra grande. */
export function PrefsPanel() {
  const [prefs, update] = useStudyPrefs();
  return (
    <details className="rounded-xl border border-zinc-200 bg-white/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
      <summary className="cursor-pointer font-medium">Mis preferencias de estudio</summary>
      <div className="mt-4 flex flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">Tarjetas por sesión de repaso</legend>
          <div className="flex flex-wrap gap-2">
            {SIZES.map((s) => (
              <label key={s.value} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition has-[:checked]:border-violet-500 has-[:checked]:bg-blue-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-violet-500 dark:has-[:checked]:bg-zinc-800 ${"border-zinc-300 dark:border-zinc-700"}`}>
                <input type="radio" name="sessionSize" className="sr-only" checked={prefs.sessionSize === s.value} onChange={() => update({ sessionSize: s.value })} />
                {s.label}
              </label>
            ))}
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Sesiones cortas cansan menos; las que sobren quedan para la siguiente.</p>
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={prefs.showSource} onChange={(e) => update({ showSource: e.target.checked })} />
          Mostrar la fuente (archivo y página) con cada respuesta
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={prefs.largeText} onChange={(e) => update({ largeText: e.target.checked })} />
          Letra más grande en las tarjetas
        </label>
      </div>
    </details>
  );
}
