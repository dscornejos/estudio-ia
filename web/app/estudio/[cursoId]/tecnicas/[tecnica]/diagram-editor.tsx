"use client";

import { useEffect, useRef, useState } from "react";
import { BoxStage } from "@/components/boards/box-stage";
import { SaveNote } from "@/components/boards/save-note";
import { useAutosave } from "@/components/boards/use-autosave";
import { btnPrimary, btnSecondary, card, field, linkBtn, muted } from "@/components/study-ui";
import { MAX_REGIONS, shortId, type Diagram, type Region } from "@/lib/study/boards";
import { type Box } from "@/lib/study/occlusion";
import type { TechniqueTopic } from "@/lib/study/technique-material";

/** Marcar qué partes de la lámina se tapan y qué hay debajo. Se guarda solo. */
export function DiagramEditor({ diagram: d, topics, onChange, onBack, onPractice }: { diagram: Diagram; topics: TechniqueTopic[]; onChange: (d: Diagram) => void; onBack: () => void; onPractice: () => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [undo, setUndo] = useState<Region[] | null>(null);
  const [title, setTitle] = useState(d.title);
  const { state, save, flush } = useAutosave(`/api/diagrams/${d.id}`);
  const label = useRef<HTMLInputElement>(null);
  const fresh = useRef(false);
  const region = d.regions.find((r) => r.id === selected);
  const full = d.regions.length >= MAX_REGIONS;

  useEffect(() => {
    // Recién dibujado: se escribe el nombre de inmediato. Con el dedo no, porque el teclado taparía la lámina.
    if (fresh.current && window.matchMedia("(pointer: fine)").matches) label.current?.focus();
    fresh.current = false;
  }, [selected]);

  function set(regions: Region[]) {
    // Deshacer devuelve la lámina entera: tras otro cambio se llevaría ese cambio.
    setUndo(null);
    onChange({ ...d, regions });
    save({ regions });
  }
  function add(b: Box) {
    if (full) return;
    const id = shortId();
    fresh.current = true;
    set([...d.regions, { id, ...b, label: "" }]);
    setSelected(id);
  }
  function remove(ids: string[]) {
    setSelected(null);
    set(d.regions.filter((r) => !ids.includes(r.id)));
    setUndo(d.regions);
  }
  const name = (r: Region, i: number) => `Recuadro ${i + 1}${r.label ? `: ${r.label}` : ", sin nombre"}`;

  return (
    <section aria-label="Editar lámina" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className={`${linkBtn} min-h-11`} onClick={() => void flush().then((ok) => ok && onBack())}>Mis láminas</button>
        <SaveNote state={state} onRetry={() => void flush()} />
      </div>
      <h3 className="-mt-3 font-serif text-xl font-semibold break-words sm:text-2xl">{d.title}</h3>
      <p className="max-w-prose">Arrastra sobre cada parte que quieras tapar. Si escribes qué hay debajo, la app corrige tu respuesta; si no, te calificas tú.</p>
      <BoxStage
        src={`/api/diagrams/${d.id}/image`}
        alt={`Lámina «${d.title}»`}
        width={d.width}
        height={d.height}
        boxes={d.regions.map((r, i) => ({ ...r, name: name(r, i) }))}
        selected={selected}
        onSelect={setSelected}
        onDraw={add}
        onChange={(id, b) => set(d.regions.map((r) => (r.id === id ? { ...r, ...b } : r)))}
        onDelete={(id) => remove([id])}
        onEnter={() => label.current?.focus()}
        boxClass={(id) => (id === selected ? "border-3 border-franja bg-resaltador/70" : "border-2 border-noche bg-noche-alta/60")}
      />
      {region ? (
        <div className={`${card} flex flex-wrap items-end gap-3 p-4`}>
          <label className="flex min-w-56 flex-1 flex-col gap-1.5 font-semibold">
            ¿Qué hay debajo?
            <input
              ref={label}
              value={region.label}
              maxLength={120}
              onChange={(e) => set(d.regions.map((r) => (r.id === region.id ? { ...r, label: e.target.value } : r)))}
              onKeyDown={(e) => {
                if (e.key === "Enter") setSelected(null);
              }}
              enterKeyHint="done"
              autoComplete="off"
              placeholder="Opcional"
              className={`${field} font-serif font-normal`}
            />
          </label>
          <button type="button" className={btnSecondary} onClick={() => remove([region.id])}>Quitar recuadro</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className={muted}>{d.regions.length === 0 ? "Aún no has tapado nada." : `${d.regions.length === 1 ? "1 parte tapada" : `${d.regions.length} partes tapadas`}. Toca una para cambiarla.`}</p>
          {undo && <button type="button" className={`${linkBtn} min-h-11`} onClick={() => set(undo)}>Deshacer</button>}
          {!full && <button type="button" className={`${linkBtn} min-h-11`} onClick={() => add({ x: 0.4, y: 0.45, w: 0.2, h: 0.08 })}>Agregar un recuadro al centro</button>}
          {d.regions.length > 1 && <button type="button" className={`${linkBtn} min-h-11`} onClick={() => remove(d.regions.map((r) => r.id))}>Quitar todos</button>}
        </div>
      )}
      {full && <p role="status">Una lámina llega hasta {MAX_REGIONS} partes.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 font-semibold">
          Nombre
          <input
            value={title}
            maxLength={120}
            onChange={(e) => {
              setTitle(e.target.value);
              const t = e.target.value.trim();
              // Vacío no se guarda: queda el nombre anterior.
              if (!t) return;
              onChange({ ...d, title: t });
              save({ title: t });
            }}
            onBlur={() => setTitle(d.title)}
            className={`${field} font-normal`}
          />
        </label>
        {topics.length > 0 && (
          <label className="flex flex-col gap-1.5 font-semibold">
            Tema
            <select
              value={d.topic_id ?? ""}
              onChange={(e) => {
                const topic_id = e.target.value || null;
                onChange({ ...d, topic_id });
                save({ topic_id });
              }}
              className={`${field} font-normal`}
            >
              <option value="">Sin tema</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {d.regions.length > 0 && <button type="button" className={`${btnPrimary} self-start`} onClick={() => void flush().then((ok) => ok && onPractice())}>Practicar</button>}
    </section>
  );
}
