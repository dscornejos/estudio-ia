/** Limpieza del texto de un mazo ajeno. Es contenido no confiable: aquí todo termina como texto plano. */

export const MAX_FRONT = 2000;
export const MAX_BACK = 4000;
export const MAX_TAGS = 10;
export const MAX_TAG = 40;
/** Un campo más largo que esto no es una tarjeta; se descarta antes de pasarle expresiones regulares. */
export const MAX_RAW_FIELD = 30_000;

/** Tarjeta lista para enviar a POST /api/courses/{id}/cards. */
export type NewCard = { front: string; back: string; tags: string[] };

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", deg: "°", plusmn: "±",
  times: "×", divide: "÷", micro: "µ", middot: "·", bull: "•", larr: "←", rarr: "→", uarr: "↑", darr: "↓", harr: "↔",
  le: "≤", ge: "≥", ne: "≠", asymp: "≈", alpha: "α", beta: "β", gamma: "γ", delta: "δ", Delta: "Δ", mu: "μ", pi: "π",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü", iquest: "¿", iexcl: "¡",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, e: string) => {
    if (e[0] !== "#") return ENTITIES[e] ?? whole;
    const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
  });
}

/** Junta espacios, quita líneas vacías seguidas y caracteres de control. */
export function tidy(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .split("\n")
    .map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type Dropped = { media: number };

/** HTML de un campo de Anki a texto plano, con las fórmulas en el formato que dibuja la app. */
export function htmlToText(html: string, dropped?: Dropped): string {
  let s = html
    .replace(/<(script|style)\b[^<>]*>[\s\S]*?(<\/\1\s*>|$)/gi, "")
    .replace(/<!--[\s\S]*?(-->|$)/g, "")
    .replace(/\[sound:[^[\]\n]*\]/g, () => {
      if (dropped) dropped.media++;
      return "";
    })
    .replace(/<(img|audio|video|object|embed)\b[^<>]*>/gi, () => {
      if (dropped) dropped.media++;
      return " (imagen o audio no importado) ";
    })
    .replace(/\n/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(div|p|li|tr|h[1-6]|ul|ol|table)\s*>/gi, "\n")
    .replace(/<(div|p|ul|ol|table|tr|h[1-6])\b[^<>]*>/gi, "\n")
    .replace(/<li\b[^<>]*>/gi, "\n• ")
    .replace(/<\/t[dh]\s*>/gi, " ")
    // Solo lo que parece una etiqueta: "a < b" escrito sin escapar se conserva.
    .replace(/<\/?[a-z][^<>]*>/gi, "");
  s = decodeEntities(s)
    .replace(/\[\$\$\]((?:(?!\[\$\$\])[\s\S])*?)\[\/\$\$\]/g, (_, f: string) => `$$${f.trim()}$$`)
    .replace(/\[\$\]((?:(?!\[\$\])[\s\S])*?)\[\/\$\]/g, (_, f: string) => `$${f.trim()}$`);
  return tidy(s);
}

/** Sin caracteres que la base rechaza: el nulo y las mitades sueltas de un par sustituto. */
export const wellFormed = (s: string) => s.replace(/[\u0000\p{Surrogate}]/gu, "");

export function cleanTags(tags: string[]): string[] {
  const one = (t: string) => {
    let out = "";
    // Por caracteres completos, hasta el largo que admite la API.
    for (const ch of wellFormed(t).replace(/[\u0001-\u001f\u007f\s]+/g, " ").trim()) {
      if (out.length + ch.length > MAX_TAG) break;
      out += ch;
    }
    return out.trim();
  };
  return [...new Set(tags.map(one).filter(Boolean))].slice(0, MAX_TAGS);
}

/** Recorta sin partir un carácter de dos unidades (emojis, símbolos matemáticos). */
export function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1).replace(/[\ud800-\udbff]$/, "");
  return `${cut}…`;
}

export type DeckReport = { cards: NewCard[]; skipped: number; truncated: number; media: number; limited: boolean };

export const MAX_IMPORT = 5000;

/** Junta las tarjetas válidas: quita vacías y repetidas, recorta las enormes y aplica el tope. */
export class DeckBuilder {
  private seen = new Set<string>();
  report: DeckReport = { cards: [], skipped: 0, truncated: 0, media: 0, limited: false };

  add(front: string, back: string, tags: string[] = []): void {
    const f = clip(wellFormed(front).trim(), MAX_FRONT);
    const b = clip(wellFormed(back).trim(), MAX_BACK);
    if (!f || !b) {
      this.report.skipped++;
      return;
    }
    const key = `${f}\u0000${b}`;
    if (this.seen.has(key)) {
      this.report.skipped++;
      return;
    }
    if (this.report.cards.length >= MAX_IMPORT) {
      this.report.limited = true;
      return;
    }
    this.seen.add(key);
    if (f.length < front.trim().length || b.length < back.trim().length) this.report.truncated++;
    this.report.cards.push({ front: f, back: b, tags: cleanTags(tags) });
  }
}
