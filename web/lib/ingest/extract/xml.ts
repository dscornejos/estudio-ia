/** Escáner XML mínimo: sin DTD, sin entidades externas. Solo 5 entidades estándar y numéricas. */

export function hasDoctypeOrEntity(xml: string): boolean {
  return /<!DOCTYPE/i.test(xml) || /<!ENTITY/i.test(xml);
}

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|lt|gt|amp|quot|apos);/g, (m, e: string) => {
    switch (e) {
      case "lt": return "<";
      case "gt": return ">";
      case "amp": return "&";
      case "quot": return '"';
      case "apos": return "'";
    }
    const cp = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return "";
    return String.fromCodePoint(cp);
  });
}

/** Quita de un DOCX los tramos con formato "texto oculto" (<w:vanish/>): la persona no los ve en Word. */
export function dropHiddenRuns(xml: string): string {
  return xml
    .split("</w:r>")
    .map((part) => {
      const vanish = /<w:vanish(?:\s+w:val="([^"]*)")?\s*\/>/.exec(part);
      if (!vanish || /^(0|false|off)$/.test(vanish[1] ?? "")) return part;
      const run = Math.max(part.lastIndexOf("<w:r>"), part.lastIndexOf("<w:r "));
      // vanish fuera del tramo (p. ej. la marca de párrafo) no oculta su texto.
      return run >= 0 && vanish.index > run ? part.slice(0, run) + "<w:r>" : part;
    })
    .join("</w:r>");
}

/**
 * Recorre los tokens relevantes de un documento: `<prefix:p ...>` (párrafo), `<prefix:t>texto</prefix:t>`,
 * `<w:tab/>`, `<w:br .../>`, `<w:lastRenderedPageBreak/>` y las filas y celdas de una tabla.
 */
export type Token =
  | { kind: "pEnd" }
  | { kind: "text"; text: string }
  | { kind: "tab" }
  | { kind: "pageBreak" }
  | { kind: "cellStart" }
  | { kind: "cellEnd" }
  | { kind: "rowEnd" };

export function tokenize(xml: string, ns: "w" | "a"): Token[] {
  const out: Token[] = [];
  const re = new RegExp(
    `<${ns}:t(?:\\s[^>]*)?>([^<]*)</${ns}:t>|</${ns}:p>|<${ns}:tab\\s*/>|<${ns}:br(\\s[^>]*)?/>|<${ns}:lastRenderedPageBreak\\s*/>|<${ns}:tc[\\s>]|</${ns}:t[cr]>`,
    "g",
  );
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const t = m[0];
    if (t.startsWith(`</${ns}:p>`)) out.push({ kind: "pEnd" });
    else if (t.startsWith(`<${ns}:tc`)) out.push({ kind: "cellStart" });
    else if (t.startsWith(`</${ns}:tc`)) out.push({ kind: "cellEnd" });
    else if (t.startsWith(`</${ns}:tr`)) out.push({ kind: "rowEnd" });
    else if (t.startsWith(`<${ns}:tab`)) out.push({ kind: "tab" });
    else if (t.startsWith(`<${ns}:lastRendered`)) out.push({ kind: "pageBreak" });
    else if (t.startsWith(`<${ns}:br`)) {
      if (ns === "w" && /w:type\s*=\s*"page"/.test(m[2] ?? "")) out.push({ kind: "pageBreak" });
      else out.push({ kind: "text", text: "\n" });
    } else out.push({ kind: "text", text: decodeEntities(m[1] ?? "") });
  }
  return out;
}

/**
 * Texto corrido por página. Cada fila de una tabla queda en una línea con sus celdas separadas por «|»: en
 * líneas sueltas se pierde qué dosis es de qué fármaco.
 */
export function pagesText(tokens: Token[]): string[] {
  const pages: string[] = [];
  /** El primero es la página; encima, una celda abierta por nivel de tabla. */
  const open: { text: string; row: string[] }[] = [{ text: "", row: [] }];
  for (const t of tokens) {
    const top = open[open.length - 1];
    if (t.kind === "text") top.text += t.text;
    else if (t.kind === "tab") top.text += "\t";
    else if (t.kind === "pEnd") top.text += "\n";
    else if (t.kind === "cellStart") open.push({ text: "", row: [] });
    else if (t.kind === "cellEnd") {
      if (open.length > 1) open.pop();
      open[open.length - 1].row.push(top.text.replace(/\s+/g, " ").trim());
    } else if (t.kind === "rowEnd") {
      if (top.row.some(Boolean)) top.text += `${top.row.join(" | ")}\n`;
      top.row = [];
    } else {
      pages.push(open[0].text);
      open[0].text = "";
    }
  }
  pages.push(open.map((o) => o.text).join("\n"));
  return pages;
}
