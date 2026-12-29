"use client";

import { SourceNote } from "@/components/generation/source-note";
import { RichText } from "@/components/practice/rich-text";
import { card } from "@/components/study-ui";
import type { ApiSource } from "@/lib/generation/client";
import type { SheetBody } from "@/lib/study/core/sheet";
import { SheetTable, TableSources } from "./sheet-table";
import { Timeline } from "./sheet-timeline";

/** La ficha completa para leer: preguntas al margen, apuntes, resumen al pie, tabla y línea de tiempo. */
export function SheetStudy({ body, sources, courseId }: { body: SheetBody; sources: ApiSource[]; courseId: string }) {
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="apuntes" className={`${card} overflow-hidden`}>
        <h3 id="apuntes" className="sr-only">Apuntes</h3>
        <dl className="divide-y divide-zinc-200 dark:divide-zinc-700">
          {body.cornell.map((c, i) => (
            <div key={i} className="grid gap-x-6 gap-y-2 p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:p-0">
              <dt className="font-serif font-semibold sm:border-r-2 sm:border-franja/60 sm:p-5"><RichText text={c.cue} /></dt>
              <dd className="flex flex-col gap-3 sm:py-5 sm:pr-6">
                <p className="font-serif text-[1.05rem] leading-relaxed"><RichText text={c.note} /></p>
                <SourceNote source={sources[c.cite] ?? null} courseId={courseId} />
              </dd>
            </div>
          ))}
        </dl>
        {body.summary && (
          <div className="flex flex-col gap-2 border-t-2 border-zinc-300 bg-zinc-50 p-5 sm:p-6 dark:border-zinc-600 dark:bg-zinc-800/50">
            <h4 className="font-bold">En resumen</h4>
            <p className="font-serif text-[1.05rem] leading-relaxed"><RichText text={body.summary.text} /></p>
          </div>
        )}
      </section>
      {body.table && (
        <section aria-labelledby="comparar" className="flex flex-col gap-3">
          <h3 id="comparar" className="text-xl font-bold">Para comparar</h3>
          <SheetTable table={body.table} />
          <TableSources table={body.table} sources={sources} courseId={courseId} />
        </section>
      )}
      {body.timeline.length > 0 && (
        <section aria-labelledby="orden" className="flex flex-col gap-4">
          <h3 id="orden" className="text-xl font-bold">En orden</h3>
          <Timeline events={body.timeline} sources={sources} courseId={courseId} />
        </section>
      )}
    </div>
  );
}
