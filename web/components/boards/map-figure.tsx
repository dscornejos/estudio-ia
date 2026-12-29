"use client";

import { useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { btnSecondary } from "@/components/styles";
import type { Graph } from "@/lib/study/boards";
import { edgePoint, layout, type Placed } from "@/lib/study/concept-map";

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
export function MapFigure({ graph, label, lookOf, onPick, onMove }: {
  graph: Graph;
  label: string;
  lookOf: (id: string) => Look;
  onPick?: (id: string) => void;
  /** Posición de todos los conceptos: el primer movimiento fija el resto donde se ve. */
  onMove?: (at: Map<string, { x: number; y: number }>) => void;
}) {
  const arrow = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [fit, setFit] = useState(false);
  const base = useMemo(() => layout(graph), [graph]);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number; on: boolean } | null>(null);
  if (base.nodes.length === 0) return null;

  const nodes = base.nodes.map((n): Placed => (drag?.on && drag.id === n.id ? { ...n, cx: n.cx + drag.dx, cy: n.cy + drag.dy } : n));
  const byId = new Map(nodes.map((n) => [n.id, n]));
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
      <div className="max-h-[60dvh] overflow-auto rounded-xl border border-zinc-300 bg-surface dark:border-zinc-600">
        <svg
          ref={svg}
          role="img"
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
          {graph.links.map((l) => {
            const [a, b] = [byId.get(l.from), byId.get(l.to)];
            if (!a || !b) return null;
            // Ida y vuelta entre los mismos dos: cada flecha se curva hacia su lado.
            const both = graph.links.some((o) => o.from === l.to && o.to === l.from);
            const len = Math.hypot(b.cx - a.cx, b.cy - a.cy) || 1;
            const bend = both ? 34 : 0;
            const [mx, my] = [(a.cx + b.cx) / 2 - ((b.cy - a.cy) / len) * bend, (a.cy + b.cy) / 2 + ((b.cx - a.cx) / len) * bend];
            const [p, q] = [edgePoint(a, mx, my), edgePoint(b, mx, my)];
            const [tx, ty] = [(p.x + 2 * mx + q.x) / 4, (p.y + 2 * my + q.y) / 4];
            return (
              <g key={l.id}>
                <path d={`M${p.x} ${p.y}Q${mx} ${my} ${q.x} ${q.y}`} fill="none" strokeWidth="1.6" markerEnd={`url(#${arrow})`} className="stroke-zinc-600 dark:stroke-zinc-300" />
                {l.text && (
                  <text x={tx} y={ty + 5} textAnchor="middle" strokeWidth="7" strokeLinejoin="round" paintOrder="stroke" className="fill-foreground stroke-surface text-[14px]">{l.text}</text>
                )}
              </g>
            );
          })}
          {nodes.map((n) => {
            const look = lookOf(n.id);
            const covered = look === "tapado" || look === "preguntado";
            return (
              <g
                key={n.id}
                className={onPick ? "cursor-pointer touch-none select-none" : undefined}
                onPointerDown={onPick && ((e) => {
                  if (e.button !== 0) return;
                  svg.current!.setPointerCapture(e.pointerId);
                  const p = point(e);
                  setDrag({ id: n.id, x: p.x, y: p.y, dx: 0, dy: 0, on: false });
                })}
              >
                <rect x={n.cx - n.w / 2} y={n.cy - n.h / 2} width={n.w} height={n.h} rx="10" strokeWidth="1.6" className={BOX[look]} />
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
