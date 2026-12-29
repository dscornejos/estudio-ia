"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/generation/client";

export type SaveState = "guardado" | "guardando" | "error";
const WAIT_MS = 700;

/**
 * Guarda solo, un momento después del último cambio y de uno en uno: un guardado lento nunca pisa a otro
 * más nuevo. Al salir de la pantalla se termina de guardar; si se cierra la página, lo pendiente se envía igual.
 */
export function useAutosave(url: string) {
  const [state, setState] = useState<SaveState>("guardado");
  const pending = useRef<object | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const running = useRef<Promise<boolean> | null>(null);

  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    if (running.current) return running.current;
    if (!pending.current) return Promise.resolve(true);
    const run = async () => {
      setState("guardando");
      while (pending.current) {
        const body = pending.current;
        pending.current = null;
        try {
          await postJson(url, body, "PATCH");
        } catch {
          // Lo que se haya cambiado mientras tanto manda sobre lo que no se pudo guardar.
          pending.current = { ...body, ...(pending.current as object | null) };
          setState("error");
          return false;
        }
      }
      setState("guardado");
      return true;
    };
    running.current = run().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [url]);

  const save = useCallback(
    (body: object) => {
      pending.current = { ...pending.current, ...body };
      setState("guardando");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), WAIT_MS);
    },
    [flush],
  );

  useEffect(() => {
    const leave = () => {
      if (!pending.current) return;
      const body = JSON.stringify(pending.current);
      pending.current = null;
      clearTimeout(timer.current);
      // keepalive admite hasta 64 KB: de sobra para una lámina o un mapa normal.
      void fetch(url, { method: "PATCH", keepalive: body.length < 60_000, headers: { "content-type": "application/json" }, body }).catch(() => undefined);
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      // En fila tras el que esté en curso, no en paralelo.
      void flush();
    };
  }, [url, flush]);

  return { state, save, flush };
}
