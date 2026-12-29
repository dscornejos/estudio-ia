"use client";

import { useEffect, useRef, useState } from "react";
import { btnSecondary } from "@/components/styles";
import type { Diagram } from "@/lib/study/boards";
import { boxStyle } from "./box-stage";
import type { FigureState } from "./recall-run";

/** Lámina en práctica: tapado lo que falta, resaltado lo que se pregunta y a la vista lo ya respondido. */
export function RegionFigure({ diagram, state }: { diagram: Diagram; state: FigureState }) {
  const [zoom, setZoom] = useState(false);
  const view = useRef<HTMLDivElement>(null);
  const region = diagram.regions.find((r) => r.id === state.current);
  const at = diagram.regions.findIndex((r) => r.id === state.current) + 1;
  const [cx, cy] = region ? [region.x + region.w / 2, region.y + region.h / 2] : [0, 0];

  useEffect(() => {
    const v = view.current;
    if (zoom && v) v.scrollTo({ left: cx * v.scrollWidth - v.clientWidth / 2, top: cy * v.scrollHeight - v.clientHeight / 2 });
  }, [zoom, cx, cy]);

  return (
    <figure className="flex flex-col gap-2">
      <div ref={view} className={zoom ? "max-h-[55dvh] overflow-auto rounded-lg" : ""}>
        <div className="relative mx-auto overflow-hidden rounded-lg border border-zinc-300 bg-white dark:border-zinc-600" style={{ aspectRatio: `${diagram.width} / ${diagram.height}`, ...(zoom ? { width: "250%" } : { maxWidth: `calc(55dvh * ${diagram.width / diagram.height})` }) }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen privada, servida por la API con la sesión */}
          <img src={`/api/diagrams/${diagram.id}/image`} alt={`Lámina «${diagram.title}». Se pregunta el recuadro ${at} de ${diagram.regions.length}.`} className="block h-full w-full" />
          {diagram.regions.map((r) => {
            const current = r.id === state.current;
            const open = state.open.has(r.id);
            const score = state.scores.get(r.id);
            const look = open
              ? current ? "border-3 border-franja" : score === 0 ? "border-2 border-dashed border-red-700" : "border-2 border-blue-600"
              : current ? "border-3 border-franja bg-resaltador" : "bg-noche-alta outline outline-white/70";
            return (
              <div key={r.id} aria-hidden="true" className={`absolute flex items-center justify-center rounded-xs text-sm font-bold text-zinc-950 ${look}`} style={boxStyle(r)}>
                {current && !open && "?"}
              </div>
            );
          })}
        </div>
      </div>
      <button type="button" aria-pressed={zoom} className={`${btnSecondary} self-start px-4 text-sm`} onClick={() => setZoom(!zoom)}>{zoom ? "Ver la lámina entera" : "Acercar"}</button>
    </figure>
  );
}
