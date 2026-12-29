"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { boxBetween, isBox, moveBox, resizeBox, type Box } from "@/lib/study/occlusion";

type Drag = { kind: "nuevo" | "mover" | "medir"; id: string; x: number; y: number; orig: Box };
export type StageBox = Box & { id: string; name: string };

export const boxStyle = (b: Box) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });

/**
 * Imagen sobre la que se dibujan recuadros arrastrando, con dedo o ratón. Con teclado: Tab llega a cada
 * recuadro, Intro pasa a su nombre, las flechas lo mueven, Mayús + flechas cambian su tamaño y Supr lo borra.
 */
export function BoxStage({ src, alt, width, height, boxes, selected, onSelect, onDraw, onChange, onDelete, onEnter, boxClass, children }: {
  src: string;
  alt: string;
  width: number;
  height: number;
  boxes: StageBox[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onDraw: (b: Box) => void;
  /** Al soltar o con cada tecla. */
  onChange: (id: string, b: Box) => void;
  onDelete: (id: string) => void;
  /** Intro sobre un recuadro: ir a escribir su nombre. */
  onEnter?: () => void;
  boxClass: (id: string) => string;
  children?: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [draft, setDraft] = useState<Box | null>(null);

  const point = (e: PointerEvent) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  function start(e: PointerEvent, kind: Drag["kind"], id: string, orig: Box) {
    if (e.button !== 0 || drag) return;
    e.stopPropagation();
    stage.current!.setPointerCapture(e.pointerId);
    onSelect(kind === "nuevo" ? null : id);
    setDrag({ kind, id, ...point(e), orig });
    setDraft(kind === "nuevo" ? null : orig);
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const p = point(e);
    if (drag.kind === "nuevo") setDraft(boxBetween(drag.x, drag.y, p.x, p.y));
    else setDraft((drag.kind === "mover" ? moveBox : resizeBox)(drag.orig, p.x - drag.x, p.y - drag.y));
  }
  function end(save: boolean) {
    if (drag && draft && save) {
      if (drag.kind !== "nuevo") {
        const o = drag.orig;
        if (o.x !== draft.x || o.y !== draft.y || o.w !== draft.w || o.h !== draft.h) onChange(drag.id, pick(draft));
      } else if (isBox(draft)) onDraw(draft);
    }
    setDrag(null);
    setDraft(null);
  }
  function key(e: KeyboardEvent, b: StageBox) {
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      return onDelete(b.id);
    }
    if (e.key === "Enter" && onEnter) {
      e.preventDefault();
      return onEnter();
    }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    onChange(b.id, pick((e.shiftKey ? resizeBox : moveBox)(b, d[0] * 0.01, d[1] * 0.01)));
  }

  return (
    <div className="mx-auto w-full" style={{ maxWidth: `calc(70dvh * ${width / height})` }}>
      <div
        ref={stage}
        onPointerDown={(e) => start(e, "nuevo", "", { x: 0, y: 0, w: 0, h: 0 })}
        onPointerMove={move}
        onPointerUp={() => end(true)}
        onPointerCancel={() => end(false)}
        className="relative cursor-crosshair touch-none overflow-hidden rounded-lg border border-zinc-300 bg-white select-none dark:border-zinc-600"
        style={{ aspectRatio: `${width} / ${height}` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- imagen privada, servida por la API con la sesión */}
        <img src={src} alt={alt} draggable={false} className="pointer-events-none block h-full w-full" />
        {boxes.map((b) => {
          const shown = drag?.id === b.id && draft ? draft : b;
          return (
            <button
              key={b.id}
              type="button"
              aria-label={b.name}
              aria-pressed={selected === b.id}
              onPointerDown={(e) => start(e, "mover", b.id, pick(b))}
              onFocus={() => onSelect(b.id)}
              onKeyDown={(e) => key(e, b)}
              className={`absolute cursor-move rounded-xs focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-blue-500 ${boxClass(b.id)}`}
              style={boxStyle(shown)}
            >
              {selected === b.id && (
                <span
                  aria-hidden="true"
                  onPointerDown={(e) => start(e, "medir", b.id, pick(b))}
                  className="absolute -right-3.5 -bottom-3.5 flex size-7 cursor-nwse-resize items-center justify-center"
                >
                  <span className="size-3.5 rounded-full border-2 border-white bg-blue-600 shadow" />
                </span>
              )}
            </button>
          );
        })}
        {drag?.kind === "nuevo" && draft && <div className="pointer-events-none absolute border-2 border-dashed border-blue-600 bg-blue-500/20" style={boxStyle(draft)} />}
        {children}
      </div>
    </div>
  );
}

const pick = ({ x, y, w, h }: Box): Box => ({ x, y, w, h });
