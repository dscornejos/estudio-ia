"use client";

import katex from "katex";
import "katex/dist/katex.min.css";
import { useMemo } from "react";

/**
 * Texto con LaTeX entre $...$ o \\(...\\) (en línea) y $$...$$ o \\[...\\] (en bloque). Lo demás se muestra
 * como texto plano. Un $ pegado a un espacio o a una cifra por fuera es dinero, no una fórmula.
 */
const PART = /(\$\$[^$]+\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)(?:[^$\n]*[^$\s])\$(?!\d))/g;

export function splitMath(text: string): { math: boolean; display: boolean; value: string }[] {
  return text
    .split(PART)
    .filter((p) => p !== "")
    .map((p) =>
      /^\\[[(][\s\S]+\\[\])]$/.test(p)
        ? { math: true, display: p[1] === "[", value: p.slice(2, -2) }
        : p.startsWith("$$") && p.endsWith("$$") && p.length > 4
        ? { math: true, display: true, value: p.slice(2, -2) }
        : p.startsWith("$") && p.endsWith("$") && p.length > 2
          ? { math: true, display: false, value: p.slice(1, -1) }
          : { math: false, display: false, value: p },
    );
}

/**
 * Una fórmula puede venir de un mazo ajeno: con macros propias, mil caracteres bastan para colgar la
 * pestaña. Las que definen macros o son enormes se muestran como texto.
 */
export const safeTex = (tex: string) => tex.length <= 1500 && !/\\(def|gdef|edef|xdef|let|futurelet|global|long|newcommand|renewcommand|providecommand)(?![a-zA-Z])/.test(tex);

function Formula({ tex, display }: { tex: string; display: boolean }) {
  // trust: false (por defecto) impide \href, \includegraphics y similares; el HTML lo genera KaTeX.
  // maxSize: una fórmula de un mazo ajeno no puede dibujar cajas gigantes.
  const html = useMemo(() => katex.renderToString(tex, { displayMode: display, throwOnError: false, output: "htmlAndMathml", maxSize: 20, maxExpand: 100 }), [tex, display]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

export function MathText({ text }: { text: string }) {
  return (
    <>
      {splitMath(text).map((p, i) => (p.math && safeTex(p.value) ? <Formula key={i} tex={p.value} display={p.display} /> : <span key={i}>{p.value}</span>))}
    </>
  );
}
