"use client";

import { useMemo, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { covers, hardBreaks, sentences, slices, type Span } from "@/lib/reader/anchor";
import type { Highlight, HighlightKind } from "@/lib/reader/types";

export type Placed = Span & { h: Highlight };

const TONE: Record<HighlightKind, string> = { importante: "sub-importante", dato: "sub-dato", duda: "sub-duda" };

/** Posición (UTF-16) de un punto del DOM dentro del texto de la página, o null si cae fuera. */
export function domOffset(root: HTMLElement, node: Node, offset: number): number | null {
  if (!root.contains(node)) return null;
  const r = document.createRange();
  r.selectNodeContents(root);
  r.setEnd(node, offset);
  return r.toString().length;
}

const onKey = (run: () => void) => (e: KeyboardEvent) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  run();
};

/**
 * Texto de una página con subrayados y cita. Cada carácter del texto está en el DOM, también los que no se
 * ven (saltos y guiones de corte): de eso dependen las posiciones de domOffset.
 */
export function PageText({
  ref,
  text,
  reflow,
  placed,
  cita,
  picked,
  tapping,
  activeId,
  onOpen,
  onTap,
}: {
  ref: Ref<HTMLDivElement>;
  text: string;
  reflow: boolean;
  placed: Placed[];
  cita: Span | null;
  /** Fragmento elegido tocando oraciones. */
  picked: Span | null;
  tapping: boolean;
  activeId: string | null;
  onOpen: (h: Highlight) => void;
  onTap: (s: Span) => void;
}) {
  const breaks = useMemo(() => hardBreaks(text, reflow), [text, reflow]);
  const units = useMemo(() => sentences(text, breaks), [text, breaks]);

  /** Un tramo sin cambios de estilo: resuelve saltos de línea y guiones de corte. */
  function plain(s: Span): ReactNode[] {
    const out: ReactNode[] = [];
    let from = s.start;
    const flush = (to: number) => {
      if (to > from) out.push(text.slice(from, to));
      from = to;
    };
    for (let i = s.start; i < s.end; i++) {
      if (text[i] !== "\n") continue;
      // Renglón vacío: el aire entre párrafos ya está puesto. El carácter sigue ahí para domOffset.
      if (breaks.has(i) && text[i - 1] === "\n" && breaks.has(i - 1)) {
        flush(i);
        out.push(<span key={i} hidden>{"\n"}</span>);
        from = i + 1;
      } else if (breaks.has(i)) {
        flush(i);
        out.push(<span key={i} className="whitespace-pre">{"\n"}</span>, <span key={`${i}-aire`} className={`block ${text[i + 1] === "\n" ? "h-[0.8em]" : "h-[0.45em]"}`} />);
        from = i + 1;
      } else if (reflow && text[i - 1] === "-" && i - 1 >= s.start && /\p{L}/u.test(text[i - 2] ?? "") && /\p{Ll}/u.test(text[i + 1] ?? "")) {
        flush(i - 1);
        out.push(<span key={i} hidden>{text.slice(i - 1, i + 1)}</span>);
        from = i + 1;
      }
    }
    flush(s.end);
    return out;
  }

  function painted(from: number, to: number, interactive: boolean): ReactNode[] {
    const spans: Span[] = [...placed, ...(cita ? [cita] : []), ...(picked ? [picked] : [])];
    return slices(from, to, spans).map((s) => {
      // Si se superponen, manda el más corto: si no, quedaría tapado y no se podría abrir.
      const top = placed.filter((p) => covers(p, s)).sort((a, b) => a.end - a.start - (b.end - b.start))[0];
      let node: ReactNode = plain(s);
      if (cita && covers(cita, s)) node = <span className="sub-cita" data-cita={s.start === cita.start ? "" : undefined}>{node}</span>;
      if (picked && covers(picked, s)) node = <span className="sub-elegido">{node}</span>;
      if (!top) return <span key={s.start}>{node}</span>;
      const common = { "data-sub": top.h.id, className: `sub ${TONE[top.h.kind]} ${top.h.note ? "sub-nota" : ""} ${top.h.id === activeId ? "sub-activo" : ""}` };
      return interactive ? (
        <span key={s.start} {...common} role="button" tabIndex={0} aria-haspopup="true" aria-expanded={top.h.id === activeId} onClick={() => {
          // Arrastrar para seleccionar encima de un subrayado no lo abre.
          if (window.getSelection()?.isCollapsed !== false) onOpen(top.h);
        }} onKeyDown={onKey(() => onOpen(top.h))}>
          {node}
        </span>
      ) : (
        <span key={s.start} {...common}>{node}</span>
      );
    });
  }

  return (
    <div ref={ref} lang="" className={`font-serif text-lg leading-[1.8] [overflow-wrap:anywhere] ${tapping ? "select-none" : ""}`}>
      {tapping
        ? units.map((u) =>
            text.slice(u.start, u.end).trim() ? (
              <span key={u.start} role="button" tabIndex={0} aria-pressed={picked !== null && covers(picked, u)} className="sub-frase" onClick={() => onTap(u)} onKeyDown={onKey(() => onTap(u))}>
                {painted(u.start, u.end, false)}
              </span>
            ) : (
              <span key={u.start}>{painted(u.start, u.end, false)}</span>
            ),
          )
        : painted(0, text.length, true)}
    </div>
  );
}
