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
        <label key={o.value} className="cursor-pointer flex min-h-11 items-center rounded-[0.625rem] border border-zinc-300 bg-surface px-4 font-medium has-checked:border-blue-700 has-checked:bg-blue-700 has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-500 dark:border-zinc-600 dark:has-checked:border-blue-400 dark:has-checked:bg-blue-400 dark:has-checked:text-zinc-950">
          <input type="radio" name="tema" value={o.value} checked={theme === o.value} onChange={() => choose(o.value)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
