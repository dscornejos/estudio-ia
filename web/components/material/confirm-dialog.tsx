"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { btnSecondary } from "@/components/styles";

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
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl bg-surface p-6 text-foreground backdrop:bg-zinc-950/60 dark:border dark:border-zinc-600"
    >
      <h2 id={titleId} className="text-xl font-bold">{title}</h2>
      <div className="mt-2 text-zinc-700 dark:text-zinc-300">{children}</div>
      <div role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">{error}</div>
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <button type="button" onClick={onCancel} disabled={busy} className={btnSecondary}>
          Cancelar
        </button>
        <button type="button" onClick={onConfirm} disabled={busy} className={`${btnSecondary} border-red-700! bg-red-700! text-white hover:bg-red-800!`}>
          {busy ? "Borrando…" : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
