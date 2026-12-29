"use client";

import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { btnSecondary } from "@/components/styles";
import type { Graph } from "@/lib/study/boards";
import { arrows, layout, type Placed } from "@/lib/study/concept-map";

const LINE = 22;
/** Menos que esto es un toque, no un arrastre. */
const SLOP = 5;

type Look = "normal" | "elegido" | "tapado" | "preguntado" | "bien" | "mal";
const BOX: Record<Look, string> = {
  normal: "fill-surface stroke-zinc-500 dark:stroke-zinc-400",
  elegido: "fill-blue-100 stroke-blue-700 stroke-[3] dark:fill-blue-900 dark:stroke-blue-300",
  tapado: "fill-zinc-300 stroke-zinc-500 dark:fill-zinc-700 dark:stroke-zinc-400",
  preguntado: "fill-resaltador stroke-franja stroke-[3]",
  bien: "fill-blue-100 stroke-blue-700 dark:fill-blue-900 dark:stroke-blue-300",
  mal: "fill-surface stroke-red-700 [stroke-dasharray:5_4] dark:stroke-red-400",
};

/**
 * Dibuja el mapa. Con onPick y onMove se puede tocar y arrastrar; sin ellos es solo una figura. Las mismas
 * relaciones deben estar escritas cerca: el dibujo no es la única forma de leerlas.
 */
export function MapFigure({ graph, label, lookOf, focus, onPick, onMove }: {
  graph: Graph;
  label: string;
  lookOf: (id: string) => Look;
  /** Concepto que debe quedar a la vista cuando el mapa no cabe entero. */
  focus?: string;
  onPick?: (id: string) => void;
  /** Posición de todos los conceptos: el primer movimiento fija el resto donde se ve. */
  onMove?: (at: Map<string, { x: number; y: number }>) => void;
}) {
  const arrow = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [fit, setFit] = useState(false);
  const base = useMemo(() => layout(graph), [graph]);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number; on: boolean } | null>(null);
  const view = useRef<HTMLDivElement>(null);
  const target = focus ? base.nodes.find((n) => n.id === focus) : undefined;
  const [fx, fy] = [target?.cx, target?.cy];
  useEffect(() => {
    const v = view.current;
    if (v && !fit && fx !== undefined && fy !== undefined) v.scrollTo({ left: fx - v.clientWidth / 2, top: fy - v.clientHeight / 2 });
  }, [fit, fx, fy]);
  // Sin concepto al que ir, el mapa se abre centrado: si no cabe, se verían solo los de la izquierda.
  const wide = base.width;
  useEffect(() => {
    const v = view.current;
    if (v && fx === undefined && v.scrollLeft === 0) v.scrollLeft = (wide - v.clientWidth) / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir: después manda quien lo mueve
  }, []);
  if (base.nodes.length === 0) return null;

  const nodes = base.nodes.map((n): Placed => (drag?.on && drag.id === n.id ? { ...n, cx: n.cx + drag.dx, cy: n.cy + drag.dy } : n));
  const lines = arrows(graph.links, nodes);
  const point = (e: PointerEvent) => {
    const m = svg.current!.getScreenCTM()!.inverse();
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
  };
  function up() {
    if (drag?.on && onMove) onMove(new Map(nodes.map((n) => [n.id, { x: Math.round(n.cx), y: Math.round(n.cy) }])));
    else if (drag) onPick?.(drag.id);
    setDrag(null);
  }

  return (
    <figure className="flex flex-col gap-2">
      <div ref={view} className="max-h-[min(60dvh,30rem)] overflow-auto rounded-xl border border-zinc-300 bg-surface dark:border-zinc-600">
        <svg
          ref={svg}
          role={onPick ? "group" : "img"}
          aria-label={label}
          viewBox={`0 0 ${base.width} ${base.height}`}
          width={base.width}
          height={base.height}
          className={`mx-auto block ${fit ? "h-auto max-w-full" : "max-w-none"}`}
          onPointerMove={(e) => {
            if (!drag) return;
            const p = point(e);
            const [dx, dy] = [p.x - drag.x, p.y - drag.y];
            setDrag({ ...drag, dx, dy, on: drag.on || (!!onMove && Math.hypot(dx, dy) > SLOP) });
          }}
          onPointerUp={up}
          onPointerCancel={() => setDrag(null)}
        >
          <defs>
            <marker id={arrow} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M0 0L10 5L0 10z" className="fill-zinc-600 dark:fill-zinc-300" />
            </marker>
          </defs>
          {lines.map((l) => <path key={l.id} d={l.path} fill="none" strokeWidth="1.6" markerEnd={`url(#${arrow})`} className="stroke-zinc-600 dark:stroke-zinc-300" />)}
          {lines.map((l) => l.text && (
            <text key={l.id} x={l.tx} y={l.ty + 5} textAnchor="middle" strokeWidth="7" strokeLinejoin="round" paintOrder="stroke" className="fill-foreground stroke-surface text-[14px]">{l.text}</text>
          ))}
          {nodes.map((n) => {
            const look = lookOf(n.id);
            const covered = look === "tapado" || look === "preguntado";
            return (
              <g
                key={n.id}
                className={onPick ? "group cursor-pointer touch-none select-none focus:outline-none" : undefined}
                {...(onPick && { role: "button", tabIndex: 0, "aria-label": n.lines.join(" "), "aria-pressed": look === "elegido" })}
                // Un lector de pantalla activa con un clic sin puntero (detail 0); el ratón ya pasó por onPointerUp.
                onClick={onPick && ((e) => e.detail === 0 && onPick(n.id))}
                onKeyDown={onPick && ((e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    return onPick(n.id);
                  }
                  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
                  if (!d || !onMove) return;
                  e.preventDefault();
                  onMove(new Map(nodes.map((m) => [m.id, { x: Math.round(m.cx + (m.id === n.id ? d[0] * 20 : 0)), y: Math.round(m.cy + (m.id === n.id ? d[1] * 20 : 0)) }])));
                })}
                onPointerDown={onPick && ((e) => {
                  if (e.button !== 0) return;
                  svg.current!.setPointerCapture(e.pointerId);
                  const p = point(e);
                  setDrag({ id: n.id, x: p.x, y: p.y, dx: 0, dy: 0, on: false });
                })}
              >
                <rect x={n.cx - n.w / 2} y={n.cy - n.h / 2} width={n.w} height={n.h} rx="10" strokeWidth="1.6" className={`${BOX[look]} group-focus-visible:stroke-blue-500 group-focus-visible:stroke-[4]`} />
                {covered
                  ? look === "preguntado" && <text x={n.cx} y={n.cy + 7} textAnchor="middle" className="fill-zinc-950 text-[20px] font-bold">?</text>
                  : n.lines.map((line, i) => <text key={i} x={n.cx} y={n.cy - ((n.lines.length - 1) * LINE) / 2 + i * LINE + 5.5} textAnchor="middle" className="fill-foreground font-serif text-[16px] font-semibold">{line}</text>)}
              </g>
            );
          })}
        </svg>
      </div>
      {base.width > 320 && <button type="button" aria-pressed={fit} className={`${btnSecondary} self-start px-4 text-sm sm:hidden`} onClick={() => setFit(!fit)}>{fit ? "Ver en tamaño normal" : "Ver el mapa entero"}</button>}
    </figure>
  );
}
