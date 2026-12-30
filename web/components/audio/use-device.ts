"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
const noop = () => () => undefined;

/** En el servidor se supone que sí: el aviso solo aparece si el navegador de verdad no puede. */
export const useCanSpeak = () => useSyncExternalStore(noop, canSpeak, () => true);

/** Voces del equipo. Varios navegadores las cargan tarde: null mientras no se sepa. */
export function useVoices(): SpeechSynthesisVoice[] | null {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[] | null>(null);
  useEffect(() => {
    if (!canSpeak()) return;
    const synth = window.speechSynthesis;
    const read = () => {
      const v = synth.getVoices();
      if (v.length) setVoices(v);
    };
    const first = setTimeout(read, 0);
    // Pasado este tiempo sin ninguna, se asume que el equipo no tiene.
    const giveUp = setTimeout(() => setVoices((v) => v ?? synth.getVoices()), 2500);
    synth.addEventListener?.("voiceschanged", read);
    return () => {
      clearTimeout(first);
      clearTimeout(giveUp);
      synth.removeEventListener?.("voiceschanged", read);
    };
  }, []);
  return voices;
}

/**
 * Mantiene la pantalla encendida mientras suena; el sistema la suelta al cambiar de app, y se vuelve a pedir.
 * Devuelve true si el equipo no deja (navegador viejo o ahorro de batería).
 */
export function useWakeLock(active: boolean): boolean {
  const supported = useSyncExternalStore(noop, () => "wakeLock" in navigator, () => true);
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then((l) => {
        if (over) return void l.release().catch(() => undefined);
        lock = l;
        setDenied(false);
      }, () => setDenied(true));
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
  return !supported || denied;
}
