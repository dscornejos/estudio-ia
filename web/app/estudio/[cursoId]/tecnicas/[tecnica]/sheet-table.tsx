"use client";

import { SourceNote } from "@/components/generation/source-note";
import { RichText } from "@/components/practice/rich-text";
import { muted } from "@/components/study-ui";
import type { ApiSource } from "@/lib/generation/client";
import type { SheetBody } from "@/lib/study/core/sheet";

type Table = NonNullable<SheetBody["table"]>;

export const cellKey = (row: number, col: number) => `${row}-${col}`;

/** Tabla comparativa. Con `shown`, las celdas que no están en el conjunto se ven tapadas y se destapan al tocarlas. */
export function SheetTable({ table, shown, onToggle }: { table: Table; shown?: Set<string>; onToggle?: (key: string) => void }) {
  return (
    // Región enfocable: en el celular la tabla se desplaza de lado y también debe poder hacerse con teclado.
    <div role="region" aria-label={table.title} tabIndex={0} className="relative -mx-1 overflow-x-auto px-1 pb-2 focus-visible:outline-2 focus-visible:outline-blue-500">
      <table className="w-full min-w-[34rem] border-collapse text-left">
        <caption className="pb-3 text-left font-serif text-lg font-semibold"><RichText text={table.title} /></caption>
        <thead>
          <tr className="border-b-2 border-zinc-300 dark:border-zinc-600">
            <td className="w-32 p-2" />
            {table.columns.map((c, i) => <th key={i} scope="col" className="p-2 align-bottom font-serif font-semibold"><RichText text={c} /></th>)}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i} className="border-b border-zinc-200 dark:border-zinc-700">
              <th scope="row" className="p-2 align-top font-semibold"><RichText text={r.aspect} /></th>
              {r.cells.map((cell, j) => {
                const key = cellKey(i, j);
                const open = !shown || shown.has(key);
                return (
                  <td key={j} className="p-1 align-top font-serif">
                    {!cell ? (
                      <span className={`block p-2 font-sans text-sm ${muted}`}>Sin dato comprobado en tu material</span>
                    ) : !shown ? (
                      <span className="block p-1"><RichText text={cell.text} /></span>
                    ) : (
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => onToggle?.(key)}
                        className={`min-h-11 w-full rounded-lg p-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 ${open ? "hover:bg-zinc-100 dark:hover:bg-zinc-800" : "border border-dashed border-zinc-400 bg-zinc-100 text-center font-sans text-sm font-semibold hover:border-zinc-600 dark:border-zinc-500 dark:bg-zinc-800 dark:hover:border-zinc-300"}`}
                      >
                        {open ? <RichText text={cell.text} /> : <>Destapar<span className="sr-only"> {r.aspect}, {table.columns[j]}</span></>}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** De qué páginas sale cada fila. */
export function TableSources({ table, sources, courseId }: { table: Table; sources: ApiSource[]; courseId: string }) {
  return (
    <details>
      <summary className="inline-block min-h-11 py-2.5 font-medium">De dónde sale la tabla</summary>
      <ul className="flex flex-col gap-4 pt-1">
        {table.rows.map((r, i) => (
          <li key={i} className="flex flex-col gap-2">
            <span className="font-semibold"><RichText text={r.aspect} /></span>
            {[...new Set(r.cells.flatMap((c) => (c ? [c.cite] : [])))].map((n) => <SourceNote key={n} source={sources[n] ?? null} courseId={courseId} />)}
          </li>
        ))}
      </ul>
    </details>
  );
}
