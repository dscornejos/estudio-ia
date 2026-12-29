"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { btnSecondary, field } from "@/components/study-ui";
import { useFocusChrome } from "@/components/use-focus-chrome";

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

  useFocusChrome(on);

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
    <div className={`flex flex-col gap-2 ${on ? "w-full" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={on} className={`${btnSecondary} max-sm:px-3`} onClick={() => setOn((v) => !v)}>
          {on ? "Salir" : <><span className="sm:hidden"><Icon name="simulacro" /></span><span className="max-sm:sr-only">Concentrarme</span></>}
        </button>
        {on && (
          <>
            <span role="timer" aria-label="Tiempo restante" className="min-w-14 text-center text-2xl font-bold tabular-nums">{clock(left)}</span>
            <button type="button" className={`${btnSecondary} max-sm:px-3`} onClick={toggle}>{end !== null ? "Pausa" : "Iniciar"}</button>
            <label className="flex items-center gap-1">
              <span className="sr-only">Duración</span>
              <select value={minutes} onChange={(e) => pick(Number(e.target.value))} className={`${field} w-auto`}>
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
