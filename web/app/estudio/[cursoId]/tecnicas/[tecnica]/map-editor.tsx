"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { MapFigure } from "@/components/boards/map-figure";
import { SaveNote } from "@/components/boards/save-note";
import { useAutosave } from "@/components/boards/use-autosave";
import { btnPrimary, btnSecondary, card, field, linkBtn, muted } from "@/components/study-ui";
import type { ConceptMap, Graph } from "@/lib/study/boards";
import { addProposition, findNode, suggestConcepts } from "@/lib/study/concept-map";
import type { TechniqueItem, TechniqueTopic } from "@/lib/study/technique-material";

const PHRASES = ["causa", "produce", "tiene", "es un tipo de", "forma parte de", "depende de", "se opone a", "ocurre antes de", "aumenta", "disminuye", "sirve para"];

/** Escribir relaciones «concepto, enlace, concepto»; el mapa se dibuja y se guarda solo. */
export function MapEditor({ map, topics, items, onChange, onBack, onPractice }: { map: ConceptMap; topics: TechniqueTopic[]; items: TechniqueItem[]; onChange: (m: ConceptMap) => void; onBack: () => void; onPractice?: () => void }) {
  const g = map.graph;
  const [from, setFrom] = useState("");
  const [text, setText] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [undo, setUndo] = useState<Graph | null>(null);
  const [title, setTitle] = useState(map.title);
  const { state, save, flush } = useAutosave(`/api/maps/${map.id}`);
  const linkInput = useRef<HTMLInputElement>(null);
  const fromInput = useRef<HTMLInputElement>(null);
  const ideas = useMemo(() => suggestConcepts(items), [items]);
  const unused = ideas.filter((t) => !findNode(g, t));
  const node = g.nodes.find((n) => n.id === selected);
  const name = (id: string) => g.nodes.find((n) => n.id === id)?.text ?? "";
  const moved = g.nodes.some((n) => n.x !== undefined);

  function set(graph: Graph) {
    // Deshacer devuelve el mapa entero: tras otro cambio se llevaría ese cambio.
    setUndo(null);
    onChange({ ...map, graph });
    save({ graph });
  }
  function removeWith(graph: Graph) {
    setSelected(null);
    set(graph);
    setUndo(g);
  }
  function add(e: FormEvent) {
    e.preventDefault();
    const r = addProposition(g, from, text, to);
    if ("error" in r) return setError(r.error);
    setError("");
    set(r);
    setText("");
    setTo("");
    // Lo normal es seguir desde el mismo concepto.
    linkInput.current?.focus();
  }
  /** Un concepto tocado llena el primer hueco libre: origen y luego destino. */
  function use(term: string) {
    setError("");
    if (!from.trim()) setFrom(term);
    else setTo(term);
  }

  return (
    <section aria-label="Editar mapa" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className={`${linkBtn} min-h-11`} onClick={() => void flush().then((ok) => ok && onBack())}>Mis mapas</button>
        <SaveNote state={state} onRetry={() => void flush()} />
      </div>
      <h3 className="-mt-3 font-serif text-xl font-semibold break-words sm:text-2xl">{map.title}</h3>
      {g.nodes.length > 0 && (
        <>
          <MapFigure
            graph={g}
            label={`Mapa «${map.title}». Las relaciones están en la lista de abajo.`}
            lookOf={(id) => (id === selected ? "elegido" : "normal")}
            onPick={(id) => {
              const again = id === selected;
              setSelected(again ? null : id);
              if (!again) {
                setFrom(name(id));
                setError("");
              }
            }}
            onMove={(at) => set({ ...g, nodes: g.nodes.map((n) => ({ ...n, ...at.get(n.id) })) })}
          />
          {node ? (
            <div className={`${card} flex flex-wrap items-end gap-3 p-4`}>
              <Rename key={node.id} text={node.text} taken={(t) => { const f = findNode(g, t); return !!f && f.id !== node.id; }} onRename={(t) => { set({ ...g, nodes: g.nodes.map((n) => (n.id === node.id ? { ...n, text: t } : n)) }); setFrom(t); }} />
              <button type="button" className={btnSecondary} onClick={() => { setFrom(""); removeWith({ nodes: g.nodes.filter((n) => n.id !== node.id), links: g.links.filter((l) => l.from !== node.id && l.to !== node.id) }); }}>Quitar concepto</button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className={muted}>Toca un concepto para seguir desde él; arrástralo para moverlo.</p>
              {undo && <button type="button" className={`${linkBtn} min-h-11`} onClick={() => set(undo)}>Deshacer</button>}
              {moved && <button type="button" className={`${linkBtn} min-h-11`} onClick={() => set({ ...g, nodes: g.nodes.map(({ id, text: t }) => ({ id, text: t })) })}>Ordenar solo</button>}
            </div>
          )}
        </>
      )}

      <form onSubmit={add} className={`${card} flex flex-col gap-4 p-4 sm:p-5`}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5 font-semibold">
            Concepto
            <input ref={fromInput} value={from} maxLength={80} list="conceptos" onChange={(e) => setFrom(e.target.value)} placeholder="Corazón" autoComplete="off" className={`${field} font-serif font-normal`} />
          </label>
          <label className="flex flex-col gap-1.5 font-semibold">
            Cómo se relaciona
            <input ref={linkInput} value={text} maxLength={60} list="enlaces" onChange={(e) => setText(e.target.value)} placeholder="bombea" autoCapitalize="none" autoComplete="off" className={`${field} font-normal`} />
          </label>
          <label className="flex flex-col gap-1.5 font-semibold max-sm:col-span-2">
            Otro concepto
            <input value={to} maxLength={80} list="conceptos" onChange={(e) => setTo(e.target.value)} placeholder="Sangre" autoComplete="off" className={`${field} font-serif font-normal`} />
          </label>
        </div>
        <datalist id="conceptos">{[...g.nodes.map((n) => n.text), ...unused].map((t) => <option key={t} value={t} />)}</datalist>
        <datalist id="enlaces">{PHRASES.map((t) => <option key={t} value={t} />)}</datalist>
        {error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={btnPrimary}>Agregar al mapa</button>
          {from && <button type="button" className={`${linkBtn} min-h-11`} onClick={() => { setFrom(""); setText(""); setTo(""); fromInput.current?.focus(); }}>Empezar desde otro concepto</button>}
        </div>
        {unused.length > 0 && (
          <details>
            <summary className="min-h-8 font-medium">Conceptos de tus flashcards</summary>
            <ul className="mt-2 flex flex-wrap gap-2">
              {unused.map((t) => <li key={t}><button type="button" className={`${btnSecondary} px-3 font-serif text-sm`} onClick={() => use(t)}>{t}</button></li>)}
            </ul>
          </details>
        )}
      </form>

      {g.links.length > 0 && (
        <details className={`${card} p-4 sm:px-5`}>
          <summary className="font-semibold">{g.links.length === 1 ? "1 relación escrita" : `${g.links.length} relaciones escritas`}</summary>
          <ul className="mt-2 divide-y divide-zinc-200 dark:divide-zinc-700">
            {g.links.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-4 py-1">
                <span className="min-w-0 font-serif break-words">{name(l.from)} <span className="font-sans">{l.text || "→"}</span> {name(l.to)}</span>
                <button type="button" className={`${linkBtn} min-h-11 shrink-0`} onClick={() => removeWith({ ...g, links: g.links.filter((x) => x.id !== l.id) })}>Quitar<span className="sr-only"> {name(l.from)} {l.text} {name(l.to)}</span></button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 font-semibold">
          Nombre del mapa
          <input
            value={title}
            maxLength={120}
            onChange={(e) => {
              setTitle(e.target.value);
              const t = e.target.value.trim();
              if (!t) return;
              onChange({ ...map, title: t });
              save({ title: t });
            }}
            onBlur={() => setTitle(map.title)}
            className={`${field} font-normal`}
          />
        </label>
        {topics.length > 0 && (
          <label className="flex flex-col gap-1.5 font-semibold">
            Tema
            <select value={map.topic_id ?? ""} onChange={(e) => { const topic_id = e.target.value || null; onChange({ ...map, topic_id }); save({ topic_id }); }} className={`${field} font-normal`}>
              <option value="">Sin tema</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {onPractice && <button type="button" className={`${btnPrimary} self-start`} onClick={() => void flush().then((ok) => ok && onPractice())}>Reconstruirlo de memoria</button>}
    </section>
  );
}

function Rename({ text, taken, onRename }: { text: string; taken: (t: string) => boolean; onRename: (t: string) => void }) {
  const [value, setValue] = useState(text);
  const clean = value.trim().replace(/\s+/g, " ");
  const repeated = taken(clean);
  return (
    <form
      className="flex min-w-56 flex-1 flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (clean && !repeated) onRename(clean);
      }}
    >
      <label className="flex min-w-48 flex-1 flex-col gap-1.5 font-semibold">
        Cambiar el nombre
        <input value={value} maxLength={80} onChange={(e) => setValue(e.target.value)} aria-invalid={repeated || undefined} className={`${field} font-serif font-normal`} />
      </label>
      {clean && clean !== text && !repeated && <button type="submit" className={btnSecondary}>Guardar nombre</button>}
      {repeated && <p role="alert" className="w-full text-sm text-red-800 dark:text-red-300">Ya hay otro concepto con ese nombre.</p>}
    </form>
  );
}
