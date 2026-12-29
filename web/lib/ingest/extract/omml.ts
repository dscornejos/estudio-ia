/**
 * Ecuaciones de Word y PowerPoint (OMML) a LaTeX. Sin esto desaparecerían del texto, y copiar solo sus
 * letras cambia lo que dicen: x² quedaría como «x2». Cubre lo habitual en apuntes; lo que no conoce
 * conserva su contenido.
 */
import { decodeEntities } from "./xml";

type Node = { tag: string; attrs: string; kids: Node[]; text: string };

/** Árbol del fragmento. Con un XML mal cerrado devuelve lo leído hasta ahí. */
function parse(xml: string): Node {
  const root: Node = { tag: "", attrs: "", kids: [], text: "" };
  const stack = [root];
  for (const m of xml.matchAll(/<(\/?)([\w:]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    const top = stack[stack.length - 1];
    if (m[5] !== undefined) top.text += decodeEntities(m[5]);
    else if (m[1]) {
      if (stack.length > 1) stack.pop();
    } else {
      const node: Node = { tag: m[2], attrs: m[3], kids: [], text: "" };
      top.kids.push(node);
      if (!m[4] && stack.length < 200) stack.push(node);
    }
  }
  return root;
}

const SYMBOLS: Record<string, string> = {
  "∑": "\\sum", "∏": "\\prod", "∫": "\\int", "∬": "\\iint", "∮": "\\oint", "∞": "\\infty", "±": "\\pm", "×": "\\times", "÷": "\\div", "·": "\\cdot",
  "≤": "\\leq", "≥": "\\geq", "≠": "\\neq", "≈": "\\approx", "→": "\\to", "⇒": "\\Rightarrow", "⇌": "\\rightleftharpoons", "∂": "\\partial", "∇": "\\nabla", "∈": "\\in", "√": "\\surd",
  "α": "\\alpha", "β": "\\beta", "γ": "\\gamma", "δ": "\\delta", "ε": "\\varepsilon", "θ": "\\theta", "λ": "\\lambda", "μ": "\\mu", "π": "\\pi", "ρ": "\\rho", "σ": "\\sigma", "τ": "\\tau", "φ": "\\varphi", "ω": "\\omega",
  "Δ": "\\Delta", "Σ": "\\Sigma", "Φ": "\\Phi", "Ω": "\\Omega",
};
/** 𝑥 (cursiva matemática) → x, y los signos que LaTeX reserva. */
function plain(s: string): string {
  const letters = s.replace(/[\u{1D400}-\u{1D7FF}ℎ]/gu, (c) => c.normalize("NFKC"));
  return [...letters].map((c) => (SYMBOLS[c] ? `${SYMBOLS[c]} ` : /[%#&$_{}]/.test(c) ? `\\${c}` : c === "\\" ? "\\backslash " : c)).join("");
}

const FUNCTIONS = /^(sin|cos|tan|cot|sec|csc|log|ln|lim|max|min|exp|det|arcsin|arccos|arctan)$/;
const child = (n: Node, tag: string) => n.kids.find((k) => k.tag === tag);
const value = (n: Node | undefined) => (n ? decodeEntities(/m:val="([^"]*)"/.exec(n.attrs)?.[1] ?? "") : undefined);

function tex(n: Node | undefined): string {
  if (!n) return "";
  const get = (tag: string) => tex(child(n, tag)).trim();
  const prop = (props: string, tag: string) => value(child(child(n, props) ?? n, tag));
  switch (n.tag) {
    case "m:t": {
      const t = n.text;
      return FUNCTIONS.test(t.trim()) ? `\\${t.trim()} ` : plain(t);
    }
    case "m:f":
      return `\\frac{${get("m:num")}}{${get("m:den")}}`;
    case "m:sSup":
      return `{${get("m:e")}}^{${get("m:sup")}}`;
    case "m:sSub":
      return `{${get("m:e")}}_{${get("m:sub")}}`;
    case "m:sSubSup":
      return `{${get("m:e")}}_{${get("m:sub")}}^{${get("m:sup")}}`;
    case "m:rad": {
      const degree = get("m:deg");
      return `\\sqrt${degree ? `[${degree}]` : ""}{${get("m:e")}}`;
    }
    case "m:nary": {
      const sub = get("m:sub");
      const sup = get("m:sup");
      return `${plain(prop("m:naryPr", "m:chr") ?? "∫").trim()}${sub ? `_{${sub}}` : ""}${sup ? `^{${sup}}` : ""} ${get("m:e")}`;
    }
    case "m:d": {
      const side = (v: string | undefined, normal: string) => (v === undefined ? normal : v === "" ? "." : /[{}]/.test(v) ? `\\${v}` : v);
      const inside = n.kids.filter((k) => k.tag === "m:e").map((k) => tex(k).trim()).join(", ");
      return `\\left${side(prop("m:dPr", "m:begChr"), "(")}${inside}\\right${side(prop("m:dPr", "m:endChr"), ")")}`;
    }
    case "m:limLow":
      return `${get("m:e")}_{${get("m:lim")}}`;
    case "m:limUpp":
      return `${get("m:e")}^{${get("m:lim")}}`;
    case "m:m":
      return `\\begin{matrix}${n.kids.filter((k) => k.tag === "m:mr").map((r) => r.kids.filter((k) => k.tag === "m:e").map((k) => tex(k).trim()).join(" & ")).join(" \\\\ ")}\\end{matrix}`;
    default:
      return /Pr$/.test(n.tag) ? "" : n.kids.map(tex).join("");
  }
}

/** Cambia cada ecuación por un tramo de texto normal con su LaTeX entre $…$. */
export function equationsToText(xml: string, ns: "w" | "a"): string {
  if (!xml.includes("<m:oMath")) return xml;
  return xml.replace(/<m:oMath(?:\s[^>]*)?>([\s\S]*?)<\/m:oMath>/g, (_, inner: string) => {
    const t = tex(parse(inner)).replace(/\s+/g, " ").trim();
    if (!t) return "";
    const safe = t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return `<${ns}:r><${ns}:t>$${safe}$</${ns}:t></${ns}:r>`;
  });
}
