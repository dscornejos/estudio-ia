"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Diálogo modal accesible basado en <dialog>: atrapa el foco, Esc cancela, devuelve el foco al cerrar. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const titleId = `dlg-${title.replace(/\W+/g, "-")}`;
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border border-zinc-400 bg-white p-6 text-zinc-900 backdrop:bg-black/50 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
      <div className="mt-2 text-zinc-700 dark:text-zinc-300">{children}</div>
      <div role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">{error}</div>
      <div className="mt-4 flex justify-end gap-3">
        <button type="button" onClick={onCancel} disabled={busy} className={`${btn} border border-zinc-400`}>
          Cancelar
        </button>
        <button type="button" onClick={onConfirm} disabled={busy} className={`${btn} bg-red-700 text-white hover:bg-red-800`}>
          {busy ? "Borrando…" : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}

const btn = "rounded-md px-4 py-2 font-medium focus:outline-2 focus:outline-offset-2 focus:outline-blue-600 disabled:opacity-60";
