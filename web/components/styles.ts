/** Clases compartidas de la interfaz. Sin JSX: las usan componentes de servidor y de cliente. */

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500";
const btn = `inline-flex min-h-11 items-center justify-center gap-2 rounded-[0.625rem] px-5 py-2 font-semibold transition-colors active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60 ${focus}`;

export const btnPrimary = `${btn} bg-blue-700 text-white hover:bg-blue-800 dark:bg-blue-400 dark:text-zinc-950 dark:hover:bg-blue-300`;
export const btnSecondary = `${btn} border border-zinc-300 bg-surface hover:border-zinc-500 hover:bg-zinc-50 dark:border-zinc-600 dark:hover:border-zinc-400 dark:hover:bg-zinc-800`;
export const btnDanger = `${btn} border border-red-700/60 text-red-800 hover:bg-red-50 dark:border-red-400/60 dark:text-red-300 dark:hover:bg-red-950/40`;

/** Enlace o botón con aspecto de enlace. */
export const linkBtn = `rounded-sm font-medium text-blue-700 underline decoration-blue-700/35 underline-offset-4 hover:decoration-current dark:text-blue-300 dark:decoration-blue-300/40 ${focus}`;

/** Superficie base: bloques que agrupan algo. */
export const card = "rounded-xl border border-zinc-200 bg-surface dark:border-zinc-700/70";

/** Campos de texto, listas y fechas. */
export const field =
  "min-h-11 w-full rounded-[0.625rem] border border-zinc-400 bg-surface px-3 py-2 focus:border-blue-600 focus:outline-2 focus:outline-offset-1 focus:outline-blue-500 disabled:opacity-60 aria-[invalid=true]:border-red-700 dark:border-zinc-500 dark:focus:border-blue-400 dark:aria-[invalid=true]:border-red-400";

/** Texto secundario. */
export const muted = "text-zinc-600 dark:text-zinc-300";

/** Aviso que no es error: tiempo, límites, cosas por confirmar. */
export const warning = "rounded-[0.625rem] bg-amber-100 px-4 py-3 text-amber-950 dark:bg-amber-950 dark:text-amber-100";

/** Acción principal al pie de una card larga: en el celular queda siempre a la vista. Va dentro de una card con p-5. */
export const footAction = "sticky bottom-(--barra) z-10 -mx-5 -mb-5 rounded-b-xl border-t border-zinc-200 bg-surface px-5 py-3 *:w-full sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:p-0 sm:*:w-auto dark:border-zinc-700";
