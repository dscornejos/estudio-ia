"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { MapFigure } from "@/components/boards/map-figure";
import { RecallRun, type RecallResult } from "@/components/boards/recall-run";
import { ConfirmDialog } from "@/components/material/confirm-dialog";
import { api } from "@/components/material/api";
import { btnPrimary, btnSecondary, card, EmptyState, field, linkBtn, ListSkeleton, muted } from "@/components/study-ui";
import { SessionEnd, useTechniqueSession, type TechniqueProps } from "@/components/techniques/session";
import { useHideIntro } from "@/components/use-focus-chrome";
import { apiJson, postJson } from "@/lib/generation/client";
import type { ConceptMap, Graph } from "@/lib/study/boards";
import { hiddenNodes, LEVELS, mapFromSheet, relationsOf, type Level } from "@/lib/study/concept-map";
import type { SheetBody } from "@/lib/study/core/sheet";
import { vocabulary } from "@/lib/study/gap-answer";
import type { TechniqueTopic } from "@/lib/study/technique-material";
import { MapEditor } from "./map-editor";

type View = { kind: "lista" } | { kind: "nuevo" } | { kind: "editar" | "practicar"; id: string };
/** Con menos enlaces no hay nada que reconstruir. */
const MIN_LINKS = 2;

/** Mapas conceptuales: hacerlos y reconstruirlos de memoria. No gasta IA. */
export function ConceptMaps({ courseId, topicId, topics, items }: TechniqueProps) {
  const [maps, setMaps] = useState<ConceptMap[] | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>({ kind: "lista" });
  const load = useCallback(
    () =>
      apiJson<{ maps: ConceptMap[] }>(`/api/courses/${courseId}/maps`)
        .then((r) => {
          setMaps(r.maps);
          setError("");
        })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : "No se pudieron cargar tus mapas.")),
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
  const replace = useCallback((m: ConceptMap) => setMaps((cur) => cur?.map((x) => (x.id === m.id ? m : x)) ?? null), []);
  /** La respuesta de una práctica puede llegar tarde: solo trae el resultado, no pisa lo editado. */
  const practiced = useCallback((m: ConceptMap) => setMaps((cur) => cur?.map((x) => (x.id === m.id ? { ...x, last_score: m.last_score, practiced_at: m.practiced_at } : x)) ?? null), []);
  const back = () => setView({ kind: "lista" });
  useHideIntro(view.kind !== "lista");

  if (!maps) {
    if (!error) return <ListSkeleton label="Cargando tus mapas…" />;
    return <p role="alert" className="text-red-800 dark:text-red-300">{error} <button type="button" className={linkBtn} onClick={() => void load()}>Reintentar</button></p>;
  }
  if (view.kind === "nuevo") {
    return <NewMap courseId={courseId} topicId={topicId} topics={topics} onCancel={back} onCreated={(m) => { setMaps((cur) => [m, ...(cur ?? [])]); setView((v) => (v.kind === "nuevo" ? { kind: "editar", id: m.id } : v)); }} />;
  }
  const open = view.kind === "lista" ? undefined : maps.find((m) => m.id === view.id);
  if (open && view.kind === "editar") {
    return (
      <MapEditor
        key={open.id}
        map={open}
        topics={topics}
        items={open.topic_id ? items.filter((i) => i.topic_id === open.topic_id) : items}
        onChange={replace}
        onBack={back}
        onPractice={open.graph.links.length >= MIN_LINKS ? () => setView({ kind: "practicar", id: open.id }) : undefined}
      />
    );
  }
  if (open && view.kind === "practicar") return <Practice key={open.id} map={open} courseId={courseId} onSaved={practiced} onExit={back} />;

  const shown = topicId ? maps.filter((m) => m.topic_id === topicId) : maps;
  if (shown.length === 0) {
    return (
      <EmptyState title={topicId && maps.length ? "Este tema no tiene mapas" : "Aún no tienes mapas"} action={<button type="button" className={btnPrimary} onClick={() => setView({ kind: "nuevo" })}>Crear un mapa</button>}>
        Escribes relaciones como «el corazón bombea la sangre» y el mapa se dibuja solo. Tus flashcards te sugieren conceptos.
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <button type="button" className={`${btnSecondary} self-start`} onClick={() => setView({ kind: "nuevo" })}>Crear un mapa</button>
      <ul className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700`}>
        {shown.map((m) => (
          <MapRow
            key={m.id}
            map={m}
            topic={topics.find((t) => t.id === m.topic_id)?.name}
            onPractice={m.graph.links.length >= MIN_LINKS ? () => setView({ kind: "practicar", id: m.id }) : undefined}
            onEdit={() => setView({ kind: "editar", id: m.id })}
            onDeleted={() => setMaps((cur) => cur?.filter((x) => x.id !== m.id) ?? null)}
          />
        ))}
      </ul>
    </div>
  );
}

function MapRow({ map: m, topic, onPractice, onEdit, onDeleted }: { map: ConceptMap; topic?: string; onPractice?: () => void; onEdit: () => void; onDeleted: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = m.graph.nodes.length;
  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/maps/${m.id}`, { method: "DELETE" });
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo borrar.");
      setBusy(false);
    }
  }
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div className="min-w-0">
        <h3 className="font-serif text-lg font-semibold break-words">{m.title}</h3>
        <p className={`text-sm ${muted}`}>
          {topic && topic !== m.title && <>{topic}. </>}{n === 1 ? "1 concepto" : `${n} conceptos`}{m.last_score === null ? ", sin reconstruir." : `. La última vez recordaste el ${Math.round(m.last_score * 100)}%.`}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
        {onPractice && <button type="button" className={btnPrimary} onClick={onPractice}>Reconstruir<span className="sr-only"> {m.title}</span></button>}
        <button type="button" className={onPractice ? `${linkBtn} min-h-11` : btnPrimary} onClick={onEdit}>{onPractice ? "Editar" : "Completar"}<span className="sr-only"> {m.title}</span></button>
        <button type="button" className={`${linkBtn} min-h-11`} onClick={() => setAsking(true)}>Borrar<span className="sr-only"> {m.title}</span></button>
      </div>
      <ConfirmDialog open={asking} title="¿Borrar el mapa?" confirmLabel="Borrar mapa" busy={busy} error={error} onConfirm={() => void remove()} onCancel={() => setAsking(false)}>
        <p>Se borra «{m.title}». No se puede deshacer.</p>
      </ConfirmDialog>
    </li>
  );
}

function NewMap({ courseId, topicId, topics, onCancel, onCreated }: { courseId: string; topicId: string | null; topics: TechniqueTopic[]; onCancel: () => void; onCreated: (m: ConceptMap) => void }) {
  const nameOf = (id: string) => topics.find((t) => t.id === id)?.name ?? "";
  const [topic, setTopic] = useState(topicId ?? "");
  /** null: sigue al tema elegido. */
  const [title, setTitle] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ topic: string; graph: Graph } | null>(null);
  const [useSheet, setUseSheet] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const topicName = nameOf(topic);
  const value = title ?? topicName;
  const start = sheet?.topic === topic ? sheet.graph : null;

  useEffect(() => {
    if (!topic || !topicName) return;
    let live = true;
    // Es una ayuda: si no hay ficha o falla, se empieza en blanco.
    apiJson<{ sheet: { body: SheetBody } | null }>(`/api/courses/${courseId}/sheets?topic_id=${topic}`)
      .then((r) => {
        const graph = r.sheet && mapFromSheet(r.sheet.body, topicName);
        if (live && graph) setSheet({ topic, graph });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [courseId, topic, topicName]);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return setError("Ponle un nombre al mapa.");
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ map: ConceptMap }>(`/api/courses/${courseId}/maps`, { title: value.trim().slice(0, 120), topic_id: topic || null, ...(start && useSheet ? { graph: start } : {}) });
      onCreated(r.map);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el mapa.");
      setBusy(false);
    }
  }
  return (
    <form onSubmit={create} className="flex max-w-prose flex-col gap-5">
      <button type="button" className={`${linkBtn} min-h-11 self-start`} onClick={onCancel}>Mis mapas</button>
      <h3 className="-mt-3 text-xl font-bold sm:text-2xl">Mapa nuevo</h3>
      {topics.length > 0 && (
        <label className="flex flex-col gap-1.5 font-semibold">
          Tema
          <select value={topic} onChange={(e) => setTopic(e.target.value)} className={`${field} font-normal`}>
            <option value="">Sin tema</option>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1.5 font-semibold">
        Nombre
        <input value={value} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={`${field} font-normal`} />
      </label>
      {start && (
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={useSheet} onChange={(e) => setUseSheet(e.target.checked)} className="mt-1" />
          <span>Empezar con las {start.links.length} relaciones de la ficha de este tema <span className={muted}>(luego puedes cambiarlas)</span></span>
        </label>
      )}
      {error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>}
      <button type="submit" disabled={busy} className={`${btnPrimary} self-start`}>{busy ? "Creando…" : "Crear el mapa"}</button>
    </form>
  );
}

function Practice({ map, courseId, onSaved, onExit }: { map: ConceptMap; courseId: string; onSaved: (m: ConceptMap) => void; onExit: () => void }) {
  const { begin, finish, failed, retry } = useTechniqueSession("mapa", courseId, map.topic_id);
  const [hidden, setHidden] = useState<string[] | null>(null);
  const [done, setDone] = useState<RecallResult[] | null>(null);
  const [unsaved, setUnsaved] = useState<number | null>(null);
  const g = map.graph;
  const text = (id: string) => g.nodes.find((n) => n.id === id)?.text ?? "";

  function start(level: Level) {
    begin();
    setDone(null);
    setHidden(hiddenNodes(g, level));
  }
  async function note(score: number) {
    setUnsaved(null);
    try {
      onSaved((await postJson<{ map: ConceptMap }>(`/api/maps/${map.id}`, { score }, "PATCH")).map);
    } catch {
      setUnsaved(score);
    }
  }
  function end(results: RecallResult[]) {
    const score = results.reduce((a, r) => a + r.score, 0) / results.length;
    setDone(results);
    finish({ results: [], items: results.length, score });
    void note(score);
  }

  if (!hidden) {
    return (
      <section aria-labelledby="nivel" className="flex flex-col gap-4">
        <button type="button" className={`${linkBtn} min-h-11 self-start`} onClick={onExit}>Mis mapas</button>
        <h3 id="nivel" className="text-xl font-bold">¿Cuántos conceptos borramos de <span className="font-serif">{map.title}</span>?</h3>
        <p className="max-w-prose">Empieza por unos pocos y borra más cada vez que lo repitas. El concepto con más relaciones queda siempre a la vista.</p>
        <div className="flex flex-wrap gap-3">
          {LEVELS.map((l, i) => <button key={l.id} type="button" className={i === 0 ? btnPrimary : btnSecondary} onClick={() => start(l.id)}>{l.label}</button>)}
        </div>
      </section>
    );
  }
  if (done) {
    const missed = done.filter((r) => r.score === 0).map((r) => text(r.id));
    return (
      <SessionEnd
        title={`Recordaste ${done.filter((r) => r.score === 1).length} de ${done.length} conceptos`}
        values={done.map((r) => r.score)}
        courseId={courseId}
        failed={failed || unsaved !== null}
        onRetry={() => {
          if (failed) retry();
          if (unsaved !== null) void note(unsaved);
        }}
        again="Reconstruirlo otra vez"
        onAgain={() => { setHidden(null); setDone(null); }}
      >
        <p className="max-w-prose">{missed.length ? <>Para repasar: <span className="font-serif">{missed.join(", ")}</span>.</> : "La próxima vez borra más conceptos."}</p>
        <button type="button" className={`${linkBtn} min-h-11 self-start`} onClick={onExit}>Volver a mis mapas</button>
      </SessionEnd>
    );
  }
  const all = new Set(hidden);
  return (
    <RecallRun
      courseId={courseId}
      steps={hidden.map((id) => ({ id, answer: text(id) }))}
      known={vocabulary(g.nodes.map((n) => n.text))}
      what="Concepto"
      question="¿Qué concepto va en el hueco amarillo?"
      clues={(id, open) => relationsOf(g, id, new Set(hidden.filter((h) => !open.has(h))))}
      figure={({ current, open, scores }) => (
        <MapFigure
          graph={g}
          focus={current}
          label={`Mapa «${map.title}» con conceptos borrados. Las relaciones del que se pregunta están escritas debajo.`}
          lookOf={(id) => (!all.has(id) ? "normal" : !open.has(id) ? (id === current ? "preguntado" : "tapado") : id === current ? "elegido" : scores.get(id) === 0 ? "mal" : "bien")}
        />
      )}
      onEnd={end}
      onExit={onExit}
    />
  );
}
