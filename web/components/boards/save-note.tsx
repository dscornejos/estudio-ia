import { linkBtn, muted } from "@/components/styles";
import type { SaveState } from "./use-autosave";

export function SaveNote({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state === "error") {
    return <p role="alert" className="text-sm text-red-800 dark:text-red-300">No se pudo guardar. <button type="button" className={linkBtn} onClick={onRetry}>Reintentar</button></p>;
  }
  return <p className={`text-sm ${muted}`}>{state === "guardando" ? "Guardando…" : "Guardado"}</p>;
}
