"use client";

import { useState } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { SelfGrade } from "@/components/practice/review";
import { RichText } from "@/components/practice/rich-text";
import { btnPrimary, btnSecondary, card, field, muted } from "@/components/study-ui";
import { SessionEnd, StepCount, useTechniqueSession } from "@/components/techniques/session";
import type { ApiSource } from "@/lib/generation/client";
import type { SheetBody } from "@/lib/study/core/sheet";
import { cellKey, SheetTable, TableSources } from "./sheet-table";
import { OrderTimeline } from "./sheet-timeline";

type Step = { kind: "note"; at: number } | { kind: "table" } | { kind: "timeline" };

/** Ponerse a prueba con la ficha: apuntes tapados, tabla tapada y línea de tiempo desordenada. */
export function SheetTest({ body, sources, courseId, session, onRestart, onExit }: {
  body: SheetBody;
  sources: ApiSource[];
  courseId: string;
  /** Ya iniciada con begin(). */
  session: ReturnType<typeof useTechniqueSession>;
  onRestart: () => void;
  onExit: () => void;
}) {
  const steps: Step[] = [
    ...body.cornell.map((_, at) => ({ kind: "note" as const, at })),
    ...(body.table ? [{ kind: "table" as const }] : []),
    ...(body.timeline.length ? [{ kind: "timeline" as const }] : []),
  ];
  const [scores, setScores] = useState<number[]>([]);
  const step = steps[scores.length] as Step | undefined;

  function next(score: number) {
    const all = [...scores, score];
    setScores(all);
    if (all.length === steps.length) session.finish({ results: [], items: all.length, score: all.reduce((a, b) => a + b, 0) / all.length });
  }

  if (!step) {
    const weak = body.cornell.filter((_, i) => scores[i] < 1);
    const solid = body.cornell.length - weak.length;
    return (
      <SessionEnd title={weak.length === 0 ? "Te sabes toda la ficha" : `Recordaste ${solid} de ${body.cornell.length} apuntes`} courseId={courseId} failed={session.failed} onRetry={session.retry} onAgain={onRestart} again="Repetir la prueba">
        {weak.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="font-semibold">Para repasar:</p>
            <ul className="flex list-disc flex-col gap-1 pl-5 font-serif">{weak.map((c, i) => <li key={i}><RichText text={c.cue} /></li>)}</ul>
          </div>
        )}
        <button type="button" className={`${btnSecondary} self-start`} onClick={onExit}>Volver a la ficha</button>
      </SessionEnd>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <StepCount at={scores.length + 1} total={steps.length} what="Paso" />
        <button type="button" className={btnSecondary} onClick={onExit}>Salir</button>
      </div>
      <section key={scores.length} aria-labelledby="paso" className={`${card} flex animate-fade-up flex-col gap-5 p-5 sm:p-7`}>
        {step.kind === "note" ? (
          <NoteStep note={body.cornell[step.at]} source={sources[body.cornell[step.at].cite] ?? null} courseId={courseId} first={scores.length === 0} onDone={next} />
        ) : step.kind === "table" ? (
          <TableStep table={body.table!} sources={sources} courseId={courseId} onDone={next} />
        ) : (
          <>
            <StepTitle>Pon los sucesos en orden</StepTitle>
            <OrderTimeline events={body.timeline} sources={sources} courseId={courseId} onDone={next} />
          </>
        )}
      </section>
    </div>
  );
}

/** Recibe el foco al cambiar de paso, para que el teclado y el lector de pantalla sigan ahí. */
function StepTitle({ children, serif = false }: { children: React.ReactNode; serif?: boolean }) {
  const [focus] = useState(() => (el: HTMLHeadingElement | null) => el?.focus());
  return <h3 id="paso" tabIndex={-1} ref={focus} className={`text-xl font-bold focus:outline-none ${serif ? "font-serif leading-snug" : ""}`}>{children}</h3>;
}

function NoteStep({ note, source, courseId, first, onDone }: { note: SheetBody["cornell"][number]; source: ApiSource | null; courseId: string; first: boolean; onDone: (score: number) => void }) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <>
      <StepTitle serif><RichText text={note.cue} /></StepTitle>
      {!open ? (
        <>
          <textarea aria-label="Tu respuesta (no se guarda)" placeholder="Escríbela o dila en voz alta" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} className={field} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={btnPrimary} onClick={() => setOpen(true)}>Ver el apunte</button>
            {first && <span className={`text-sm ${muted}`}>Responde primero sin mirar.</span>}
          </div>
        </>
      ) : (
        <div role="status" className="flex flex-col gap-4">
          {draft.trim() && <p>Tu respuesta: <span className="font-serif whitespace-pre-line">{draft}</span></p>}
          <p className="font-serif text-lg leading-relaxed"><RichText text={note.note} /></p>
          <SourceNote source={source} courseId={courseId} />
          <SelfGrade value={null} busy={false} about="este apunte" onGrade={onDone} />
        </div>
      )}
    </>
  );
}

function TableStep({ table, sources, courseId, onDone }: { table: NonNullable<SheetBody["table"]>; sources: ApiSource[]; courseId: string; onDone: (score: number) => void }) {
  const [shown, setShown] = useState<Set<string>>(new Set());
  const all = table.rows.flatMap((r, i) => r.cells.flatMap((c, j) => (c ? [cellKey(i, j)] : [])));
  /** Destapada alguna vez: volver a tapar una celda no quita la calificación. */
  const [done, setDone] = useState(false);
  function reveal(next: Set<string>) {
    setShown(next);
    if (all.every((k) => next.has(k))) setDone(true);
  }
  function toggle(k: string) {
    const next = new Set(shown);
    if (!next.delete(k)) next.add(k);
    reveal(next);
  }
  return (
    <>
      <StepTitle>Completa la tabla de memoria</StepTitle>
      <p>Di qué va en cada celda y destápala para comprobar.</p>
      <SheetTable table={table} shown={shown} onToggle={toggle} />
      {done ? (
        <>
          <TableSources table={table} sources={sources} courseId={courseId} />
          <SelfGrade value={null} busy={false} about="la tabla" onGrade={onDone} />
        </>
      ) : (
        <button type="button" className={`${btnSecondary} self-start`} onClick={() => reveal(new Set(all))}>Destapar todo</button>
      )}
    </>
  );
}
