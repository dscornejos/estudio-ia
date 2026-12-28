"use client";

import { useSyncExternalStore } from "react";
import { THEME_KEY } from "@/lib/theme";

const OPTIONS = [
  { value: "system", label: "Como mi dispositivo" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
];

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const current = () => document.documentElement.dataset.theme ?? "system";

function choose(value: string) {
  if (value === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = value;
  try {
    if (value === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, value);
  } catch {}
  listeners.forEach((l) => l());
}

export function ThemeChoice() {
  const theme = useSyncExternalStore(subscribe, current, () => "system");
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">Tema</legend>
      {OPTIONS.map((o) => (
        <label key={o.value} className="cursor-pointer rounded-lg border border-zinc-300 px-4 py-2.5 has-checked:border-violet-500 has-checked:bg-blue-50 has-focus-visible:outline-2 has-focus-visible:outline-violet-500 dark:border-zinc-700 dark:has-checked:bg-zinc-800">
          <input type="radio" name="tema" value={o.value} checked={theme === o.value} onChange={() => choose(o.value)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
