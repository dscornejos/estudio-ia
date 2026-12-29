"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RecallRun, type RecallResult } from "@/components/boards/recall-run";
import { RegionFigure } from "@/components/boards/region-figure";
import { ConfirmDialog } from "@/components/material/confirm-dialog";
import { api } from "@/components/material/api";
import { btnPrimary, btnSecondary, card, EmptyState, linkBtn, ListSkeleton, muted } from "@/components/study-ui";
import { SessionEnd, useTechniqueSession, type TechniqueProps } from "@/components/techniques/session";
import { useHideIntro } from "@/components/use-focus-chrome";
import { apiJson, postJson } from "@/lib/generation/client";
import type { Diagram, Region } from "@/lib/study/boards";
import { vocabulary } from "@/lib/study/gap-answer";
import { pendingRegions, sessionRegions } from "@/lib/study/occlusion";
import { DiagramEditor } from "./diagram-editor";
import { DiagramSource } from "./diagram-source";

type View = { kind: "lista" } | { kind: "nueva" } | { kind: "editar" | "practicar"; id: string };

/** Láminas con partes tapadas: crearlas, marcarlas y practicarlas. No gasta IA. */
export function ImageOcclusion({ courseId, topicId, topics }: TechniqueProps) {
  const [diagrams, setDiagrams] = useState<Diagram[] | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>({ kind: "lista" });
  const load = useCallback(
    () =>
      apiJson<{ diagrams: Diagram[] }>(`/api/courses/${courseId}/diagrams`)
        .then((r) => {
          setDiagrams(r.diagrams);
          setError("");
        })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : "No se pudieron cargar tus láminas.")),
    [courseId],
  );
  const listing = useRef(true);
  useEffect(() => {
    listing.current = view.kind === "lista";
  }, [view.kind]);
  useEffect(() => {
    // Next repite este efecto al volver de otra página: con el editor abierto pisaría lo que se está cambiando.
    if (listing.current) void load();
  }, [load]);

  const replace = useCallback((d: Diagram) => setDiagrams((cur) => cur?.map((x) => (x.id === d.id ? d : x)) ?? null), []);
  /** La respuesta de una práctica puede llegar tarde: solo trae el resultado, no pisa lo editado. */
  const practiced = useCallback((d: Diagram) => setDiagrams((cur) => cur?.map((x) => (x.id === d.id ? { ...x, progress: d.progress, practiced_at: d.practiced_at } : x)) ?? null), []);
  const back = () => setView({ kind: "lista" });
  useHideIntro(view.kind !== "lista");

  if (!diagrams) {
    if (!error) return <ListSkeleton label="Cargando tus láminas…" />;
    return <p role="alert" className="text-red-800 dark:text-red-300">{error} <button type="button" className={linkBtn} onClick={() => void load()}>Reintentar</button></p>;
  }
  if (view.kind === "nueva") {
    return (
      <DiagramSource
        courseId={courseId}
        topicId={topicId}
        topics={topics}
        onCancel={back}
        onCreated={(d) => {
          setDiagrams((cur) => [d, ...(cur ?? [])]);
          // Si ya se salió del formulario, no se cambia de pantalla.
          setView((v) => (v.kind === "nueva" ? { kind: "editar", id: d.id } : v));
        }}
      />
    );
  }
  const open = view.kind === "lista" ? undefined : diagrams.find((d) => d.id === view.id);
  if (open && view.kind === "editar") {
    return <DiagramEditor key={open.id} diagram={open} topics={topics} onChange={replace} onBack={back} onPractice={() => setView({ kind: "practicar", id: open.id })} />;
  }
  if (open && view.kind === "practicar") {
    return <Practice key={open.id} diagram={open} courseId={courseId} onSaved={practiced} onExit={back} />;
  }

  const shown = topicId ? diagrams.filter((d) => d.topic_id === topicId) : diagrams;
  if (shown.length === 0) {
    return (
      <EmptyState title={topicId && diagrams.length ? "Este tema no tiene láminas" : "Aún no tienes láminas"} action={<button type="button" className={btnPrimary} onClick={() => setView({ kind: "nueva" })}>Crear una lámina</button>}>
        Usa una foto, una imagen o una página de tus PDF: un corte de anatomía, un circuito, un mapa. En los PDF encontramos los rótulos por ti.
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <button type="button" className={`${btnSecondary} self-start`} onClick={() => setView({ kind: "nueva" })}>Crear una lámina</button>
      <ul className="grid gap-4 sm:grid-cols-2">
        {shown.map((d) => (
          <DiagramCard
            key={d.id}
            diagram={d}
            topic={topics.find((t) => t.id === d.topic_id)?.name}
            onPractice={() => setView({ kind: "practicar", id: d.id })}
            onEdit={() => setView({ kind: "editar", id: d.id })}
            onDeleted={() => setDiagrams((cur) => cur?.filter((x) => x.id !== d.id) ?? null)}
          />
        ))}
      </ul>
    </div>
  );
}

function DiagramCard({ diagram: d, topic, onPractice, onEdit, onDeleted }: { diagram: Diagram; topic?: string; onPractice: () => void; onEdit: () => void; onDeleted: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = d.regions.length;
  const left = pendingRegions(d.regions, d.progress);
  const status = n === 0 ? "Sin partes tapadas" : !d.practiced_at ? `${n === 1 ? "1 parte" : `${n} partes`}, sin practicar` : left === 0 ? `Sabías ${n === 1 ? "la única parte" : `las ${n} partes`}` : `Te ${left === 1 ? "falta" : "faltan"} ${left} de ${n}`;

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/diagrams/${d.id}`, { method: "DELETE" });
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo borrar.");
      setBusy(false);
    }
  }
  return (
    <li className={`${card} flex flex-col overflow-hidden`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- imagen privada, servida por la API con la sesión */}
      <img src={`/api/diagrams/${d.id}/image`} alt="" loading="lazy" className="h-40 w-full bg-white object-contain" />
      <div className="flex flex-1 flex-col gap-3 border-t border-zinc-200 p-4 dark:border-zinc-700">
        <div>
          <h3 className="font-serif text-lg font-semibold break-words">{d.title}</h3>
          <p className={`text-sm ${muted}`}>{topic && <>{topic}. </>}{status}.</p>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          {n > 0 && <button type="button" className={btnPrimary} onClick={onPractice}>Practicar<span className="sr-only"> {d.title}</span></button>}
          <button type="button" className={n > 0 ? `${linkBtn} min-h-11` : btnPrimary} onClick={onEdit}>{n > 0 ? "Editar" : "Tapar partes"}<span className="sr-only"> de {d.title}</span></button>
          <button type="button" className={`${linkBtn} min-h-11`} onClick={() => setAsking(true)}>Borrar<span className="sr-only"> {d.title}</span></button>
        </div>
      </div>
      <ConfirmDialog open={asking} title="¿Borrar la lámina?" confirmLabel="Borrar lámina" busy={busy} error={error} onConfirm={() => void remove()} onCancel={() => setAsking(false)}>
        <p>Se borran «{d.title}» y tus avances en ella. No se puede deshacer.</p>
      </ConfirmDialog>
    </li>
  );
}

function Practice({ diagram, courseId, onSaved, onExit }: { diagram: Diagram; courseId: string; onSaved: (d: Diagram) => void; onExit: () => void }) {
  const { begin, finish, failed, retry } = useTechniqueSession("imagenes", courseId, diagram.topic_id);
  const [round, setRound] = useState<{ n: number; regions: Region[] }>(() => ({ n: 1, regions: sessionRegions(diagram.regions, diagram.progress) }));
  const [done, setDone] = useState<RecallResult[] | null>(null);
  /** Resultado que no se pudo anotar en la lámina. */
  const [unsaved, setUnsaved] = useState<RecallResult[] | null>(null);
  useEffect(() => begin(), [begin, round.n]);

  async function note(results: RecallResult[]) {
    setUnsaved(null);
    try {
      const r = await postJson<{ diagram: Diagram }>(`/api/diagrams/${diagram.id}`, { results: Object.fromEntries(results.map((x) => [x.id, x.score])) }, "PATCH");
      onSaved(r.diagram);
    } catch {
      setUnsaved(results);
    }
  }
  function end(results: RecallResult[]) {
    setDone(results);
    finish({ results: [], items: results.length, score: results.reduce((a, r) => a + r.score, 0) / results.length });
    void note(results);
  }

  if (done) {
    const missed = done.filter((r) => r.score === 0).flatMap((r) => diagram.regions.find((x) => x.id === r.id)?.label || []);
    return (
      <SessionEnd
        title={`Recordaste ${done.filter((r) => r.score === 1).length} de ${done.length}`}
        values={done.map((r) => r.score)}
        courseId={courseId}
        failed={failed || unsaved !== null}
        onRetry={() => {
          if (failed) retry();
          if (unsaved) void note(unsaved);
        }}
        again="Practicar otra vez"
        onAgain={() => {
          setRound({ n: round.n + 1, regions: sessionRegions(diagram.regions, diagram.progress) });
          setDone(null);
        }}
      >
        {missed.length > 0 && <p className="max-w-prose">Para repasar: <span className="font-serif">{missed.join(", ")}</span>.</p>}
        {diagram.regions.length > done.length && <p className={muted}>La lámina tiene {diagram.regions.length} partes; las demás salen en la próxima ronda.</p>}
        <button type="button" className={`${linkBtn} min-h-11 self-start`} onClick={onExit}>Volver a mis láminas</button>
      </SessionEnd>
    );
  }
  return (
    <RecallRun
      courseId={courseId}
      key={round.n}
      steps={round.regions.map((r) => ({ id: r.id, answer: r.label || null }))}
      known={vocabulary(diagram.regions.map((r) => r.label))}
      what="Parte"
      question="¿Qué hay debajo del recuadro amarillo?"
      figure={(state) => <RegionFigure diagram={diagram} state={state} />}
      onEnd={end}
      onExit={onExit}
    />
  );
}
