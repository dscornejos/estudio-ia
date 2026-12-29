"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { btnSecondary, card, linkBtn } from "@/components/study-ui";
import { isIos } from "@/lib/platform";

type InstallEvent = Event & { prompt: () => Promise<void> };
const KEY = "estudiora-sin-instalar";
const noop = () => () => {};

/** En iPhone no hay aviso del navegador: se explica a mano. */
const isIosBrowser = () =>
  isIos(navigator.userAgent, navigator.maxTouchPoints) && !window.matchMedia("(display-mode: standalone)").matches;

/** Ofrece instalar la app en el celular. Se puede descartar y no vuelve a salir. */
export function InstallHint() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [closed, setClosed] = useState(false);
  const ios = useSyncExternalStore(noop, isIosBrowser, () => false);
  const dismissed = useSyncExternalStore(noop, () => read(), () => true);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (closed || dismissed || (!event && !ios)) return null;
  const close = () => {
    setClosed(true);
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
  };
  return (
    <aside aria-label="Instalar la app" className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`}>
      <p className="min-w-0 flex-1 basis-60">
        <span className="font-bold">Ten Estudiora a un toque.</span>{" "}
        {event ? "Instálala en tu dispositivo, sin tienda de apps." : "En Safari, toca Compartir y luego «Agregar a inicio»."}
      </p>
      <div className="flex gap-2">
        {event && (
          <button type="button" className={btnSecondary} onClick={() => void event.prompt().finally(close)}>Instalar</button>
        )}
        <button type="button" className={`${linkBtn} min-h-11 px-2`} onClick={close}>Ahora no</button>
      </div>
    </aside>
  );
}

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
