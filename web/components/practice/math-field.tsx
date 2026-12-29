"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { MathText } from "@/components/math-text";
import { field, muted } from "@/components/styles";
import { preview } from "@/lib/math/answer";

/** Lo que cuesta encontrar en el teclado de un celular. back: dónde queda el cursor, contando desde el final. */
const KEYS: { show: string; insert: string; back?: number; name: string }[] = [
  { show: "/", insert: "/", name: "Fracción o división" },
  { show: "xⁿ", insert: "^", name: "Potencia" },
  { show: "√", insert: "√()", back: 1, name: "Raíz cuadrada" },
  { show: "(", insert: "(", name: "Abrir paréntesis" },
  { show: ")", insert: ")", name: "Cerrar paréntesis" },
  { show: "=", insert: "=", name: "Igual" },
  { show: "+", insert: "+", name: "Más" },
  { show: "−", insert: "-", name: "Menos" },
  { show: "·", insert: "·", name: "Por" },
  { show: "π", insert: "π", name: "Pi" },
  { show: "±", insert: "±", name: "Más menos" },
  { show: "°", insert: "°", name: "Grados" },
  { show: "sen", insert: "sen()", back: 1, name: "Seno" },
  { show: "cos", insert: "cos()", back: 1, name: "Coseno" },
  { show: "ln", insert: "ln()", back: 1, name: "Logaritmo natural" },
];

/** Una línea escrita a mano, como fórmula si se entiende y tal cual si no. */
export function MathLine({ text }: { text: string }) {
  const tex = preview(text);
  return tex ? <MathText text={`$${tex}$`} /> : <span className="break-words whitespace-pre-line">{text}</span>;
}

type Props = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** Varias líneas: sin vista previa, cada una se lee aparte. */
  rows?: number;
  placeholder?: string;
  maxLength?: number;
  hideLabel?: boolean;
  onEnter?: () => void;
  /** Toma el foco al aparecer. */
  focus?: boolean;
};

/** ¿Conviene ofrecer símbolos? Hay fórmulas o números, y no es código. */
export const looksMath = (text: string) => !text.includes("```") && /\$|\\\(|\d/.test(text);

/**
 * Campo para escribir matemática con el teclado normal: fila de símbolos al enfocarlo y, debajo, cómo se
 * entiende lo escrito. La vista previa importa: 1/2x y 1/(2x) no son lo mismo.
 */
export function MathField({ label, value, onChange, rows, placeholder, maxLength = 300, hideLabel, onEnter, focus }: Props) {
  const id = useId();
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  const tex = rows ? null : preview(value);

  function insert(k: (typeof KEYS)[number]) {
    const el = ref.current;
    if (!el) return;
    const [from, to] = [el.selectionStart ?? value.length, el.selectionEnd ?? value.length];
    const picked = k.back ? value.slice(from, to) : "";
    const piece = picked ? `${k.insert.slice(0, -1)}${picked})` : k.insert;
    const next = value.slice(0, from) + piece + value.slice(to);
    if (next.length > maxLength) return;
    onChange(next);
    const caret = from + piece.length - (picked ? 0 : (k.back ?? 0));
    // El cursor se coloca cuando React ya pintó el texto nuevo.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }

  const common = {
    id,
    ref,
    value,
    placeholder,
    maxLength,
    autoCapitalize: "none",
    autoCorrect: "off",
    autoComplete: "off",
    spellCheck: false,
    onFocus: () => setActive(true),
    className: `${field} text-lg`,
  } as const;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "font-semibold"}>{label}</label>
      {rows ? (
        <textarea {...common} rows={rows} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input
          {...common}
          type="text"
          aria-describedby={tex ? `${id}-p` : undefined}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key !== "Enter" || !onEnter) return;
            e.preventDefault();
            onEnter();
          }}
        />
      )}
      {active && (
        <div role="group" aria-label={`Símbolos para ${label.toLowerCase()}`} className="-mx-1 flex gap-1.5 overflow-x-auto p-1 sm:flex-wrap">
          {KEYS.map((k) => (
            <button
              key={k.show}
              type="button"
              aria-label={k.name}
              // Sin esto el campo pierde el foco y el teclado del celular se cierra con cada símbolo.
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insert(k)}
              className="flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-zinc-300 bg-surface px-2.5 text-lg transition-colors hover:border-zinc-500 focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-zinc-600 dark:hover:border-zinc-400"
            >
              {k.show}
            </button>
          ))}
        </div>
      )}
      {tex && (
        <p id={`${id}-p`} className="max-w-full overflow-x-auto py-0.5">
          <span className={`text-sm ${muted}`}>Se lee: </span>
          <span className="font-serif text-lg"><MathText text={`$${tex}$`} /></span>
        </p>
      )}
    </div>
  );
}
