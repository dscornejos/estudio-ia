"use client";

import { useEffect, useRef } from "react";

/** Cuánto hay que mantener el dedo para salir: un roce en el bolsillo no basta. */
const HOLD_MS = 1200;

/**
 * Pantalla en negro para guardar el celular en el bolsillo sin bloquearlo: la voz sigue y los toques no
 * hacen nada. Se sale manteniendo pulsado el botón; con teclado, con Escape o Enter.
 */
export function Pocket({ status, warn, done = false, onExit }: { status: string; warn: boolean; done?: boolean; onExit: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const release = () => {
    if (hold.current) clearTimeout(hold.current);
    hold.current = null;
  };
  useEffect(() => {
    const d = dialog.current;
    d?.showModal();
    return () => {
      release();
      d?.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label="Modo bolsillo"
      onCancel={(e) => {
        e.preventDefault();
        onExit();
      }}
      onContextMenu={(e) => e.preventDefault()}
      className="m-0 h-dvh max-h-none w-screen max-w-none touch-none bg-black text-zinc-400 select-none [-webkit-touch-callout:none] backdrop:bg-black"
    >
      <div className="flex h-full flex-col items-center justify-between gap-6 px-6 pt-[max(4rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))] text-center">
        <div className="flex flex-col gap-3">
          <p role="status" className="text-lg font-semibold">{status}</p>
          {!done && <p>La pantalla sigue encendida mientras suena: no la bloquees.</p>}
          {warn && <p>Este celular no deja mantenerla encendida. Pon el bloqueo automático en «Nunca» mientras escuchas.</p>}
        </div>
        <button
          type="button"
          className="min-h-20 w-full max-w-sm rounded-2xl border border-zinc-600 px-4 font-semibold focus-visible:outline-2 focus-visible:outline-blue-400"
          onPointerDown={() => {
            release();
            hold.current = setTimeout(onExit, HOLD_MS);
          }}
          onPointerUp={release}
          onPointerLeave={release}
          onPointerCancel={release}
          // detail 0: teclado o lector de pantalla, que no son un roce.
          onClick={(e) => e.detail === 0 && onExit()}
        >
          Mantén pulsado para ver la pantalla
        </button>
      </div>
    </dialog>
  );
}
