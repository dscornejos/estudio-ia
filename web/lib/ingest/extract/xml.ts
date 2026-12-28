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
 * `<w:tab/>`, `<w:br .../>` y `<w:lastRenderedPageBreak/>`.
 */
export type Token =
  | { kind: "pEnd" }
  | { kind: "text"; text: string }
  | { kind: "tab" }
  | { kind: "pageBreak" };

export function tokenize(xml: string, ns: "w" | "a"): Token[] {
  const out: Token[] = [];
  const re = new RegExp(
    `<${ns}:t(?:\\s[^>]*)?>([^<]*)</${ns}:t>|</${ns}:p>|<${ns}:tab\\s*/>|<${ns}:br(\\s[^>]*)?/>|<${ns}:lastRenderedPageBreak\\s*/>`,
    "g",
  );
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const t = m[0];
    if (t.startsWith(`</${ns}:p>`)) out.push({ kind: "pEnd" });
    else if (t.startsWith(`<${ns}:tab`)) out.push({ kind: "tab" });
    else if (t.startsWith(`<${ns}:lastRendered`)) out.push({ kind: "pageBreak" });
    else if (t.startsWith(`<${ns}:br`)) {
      if (ns === "w" && /w:type\s*=\s*"page"/.test(m[2] ?? "")) out.push({ kind: "pageBreak" });
      else out.push({ kind: "text", text: "\n" });
    } else out.push({ kind: "text", text: decodeEntities(m[1] ?? "") });
  }
  return out;
}
