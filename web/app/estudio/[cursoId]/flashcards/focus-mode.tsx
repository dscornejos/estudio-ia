"use client";

import { useEffect, useRef, useState } from "react";
import { btnSecondary } from "@/components/study-ui";

const MINUTES = [15, 25, 50];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * Modo concentración: oculta la navegación y lleva un temporizador. La hora de fin se calcula con el
 * reloj, así que no se atrasa si la pestaña queda en segundo plano.
 */
export function FocusMode() {
  const [on, setOn] = useState(false);
  const [minutes, setMinutes] = useState(25);
  const [end, setEnd] = useState<number | null>(null);
  const [left, setLeft] = useState(25 * 60);
  const announced = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.dataset.focus = "on";
    return () => void delete root.dataset.focus;
  }, [on]);

  useEffect(() => {
    if (end === null) return;
    const tick = () => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        setEnd(null);
        if (announced.current) announced.current.textContent = "Tiempo cumplido. Buen momento para una pausa corta.";
      }
    };
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [end]);

  function pick(m: number) {
    setMinutes(m);
    setEnd(null);
    setLeft(m * 60);
    if (announced.current) announced.current.textContent = "";
  }
  function toggle() {
    if (end !== null) return setEnd(null);
    const s = left || minutes * 60;
    if (announced.current) announced.current.textContent = "";
    setLeft(s);
    setEnd(Date.now() + s * 1000);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" aria-pressed={on} className={`${btnSecondary} py-2 aria-pressed:border-violet-500`} onClick={() => setOn((v) => !v)}>
          {on ? "Salir de concentración" : "Modo concentración"}
        </button>
        {on && (
          <>
            <span role="timer" aria-label="Tiempo restante" className="min-w-14 text-center text-lg font-semibold tabular-nums">{clock(left)}</span>
            <button type="button" className={`${btnSecondary} py-2`} onClick={toggle}>{end !== null ? "Pausa" : "Iniciar"}</button>
            <label className="flex items-center gap-1">
              <span className="sr-only">Duración</span>
              <select value={minutes} onChange={(e) => pick(Number(e.target.value))} className="rounded-md border border-zinc-300 bg-transparent px-2 py-2 dark:border-zinc-700 dark:bg-zinc-900">
                {MINUTES.map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
            </label>
          </>
        )}
      </div>
      <p ref={announced} role="status" className="text-sm font-medium empty:hidden" />
    </div>
  );
}
