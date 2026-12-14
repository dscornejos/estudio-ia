"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_PREFS, parsePrefs, PREFS_KEY, type StudyPrefs } from "@/lib/study/prefs";

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: StudyPrefs } | null = null;

function read(): StudyPrefs {
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem(PREFS_KEY);
  if (!cache || cache.raw !== raw) cache = { raw, value: parsePrefs(raw) };
  return cache.value;
}

/** Preferencias de estudio en localStorage, sincronizadas entre componentes y pestañas. */
export function useStudyPrefs(): [StudyPrefs, (patch: Partial<StudyPrefs>) => void] {
  const prefs = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      window.addEventListener("storage", cb);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", cb);
      };
    },
    read,
    () => DEFAULT_PREFS,
  );
  const update = useCallback((patch: Partial<StudyPrefs>) => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify({ ...read(), ...patch }));
    } catch {
      /* sin almacenamiento (modo privado): la preferencia vale solo mientras dure la página */
    }
    listeners.forEach((l) => l());
  }, []);
  return [prefs, update];
}
