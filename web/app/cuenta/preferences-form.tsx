"use client";

import { useActionState } from "react";
import { Notice, Submit } from "@/components/form";
import { initialState } from "@/lib/auth/state";
import { ANSWER_STYLE_LABELS, DAILY_CARDS, DIFFICULTY_LABELS, FOCUS_LABELS, type StudyPreferences } from "@/lib/study/preferences";
import { updatePreferences } from "./actions";

function Choice({ label, name, value, options }: { label: string; name: string; value: string; options: [string, string][] }) {
  return (
    <label className="flex flex-col gap-1 font-medium">
      {label}
      <select name={name} defaultValue={value} className="rounded-md border border-zinc-400 px-3 py-2 font-normal dark:bg-zinc-900">
        {options.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
  );
}

export function PreferencesForm({ prefs }: { prefs: StudyPreferences }) {
  const [state, action, pending] = useActionState(updatePreferences, initialState);
  return (
    // La key rehace los campos con lo guardado: React reinicia el formulario tras la acción.
    <form key={JSON.stringify(prefs)} action={action} className="flex flex-col gap-4">
      {state.message && <Notice ok={state.ok}>{state.message}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Choice label="Dificultad" name="difficulty" value={prefs.difficulty} options={Object.entries(DIFFICULTY_LABELS)} />
        <Choice label="Respuestas" name="answer_style" value={prefs.answer_style} options={Object.entries(ANSWER_STYLE_LABELS)} />
        <Choice label="Enfoque" name="focus" value={prefs.focus} options={Object.entries(FOCUS_LABELS)} />
        <Choice label="Tarjetas por sesión" name="daily_cards" value={String(prefs.daily_cards)} options={DAILY_CARDS.map((n) => [String(n), String(n)])} />
      </div>
      <div>
        <Submit pending={pending}>Guardar preferencias</Submit>
      </div>
    </form>
  );
}
