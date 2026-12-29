/** Posiciones dentro del texto de una página. Todo cuenta unidades UTF-16 (como JS), salvo lo que va a la base. */
export type Span = { start: number; end: number };

/** Postgres cuenta caracteres Unicode; JS cuenta 2 por los de fuera del plano básico (𝑥, emojis). */
export function toCodePoints(text: string, at: number): number {
  let n = 0;
  for (let i = 0; i < at && i < text.length; n++) i += text.codePointAt(i)! > 0xffff ? 2 : 1;
  return n;
}
export function fromCodePoints(text: string, at: number): number {
  let i = 0;
  for (let n = 0; n < at && i < text.length; n++) i += text.codePointAt(i)! > 0xffff ? 2 : 1;
  return i;
}

const WORD = /[\p{L}\p{N}]/u;
const isWord = (c: string | undefined) => c !== undefined && WORD.test(c);

/** Quita espacios de los bordes y completa las palabras a medio seleccionar. null si no queda nada. */
export function snap(text: string, span: Span): Span | null {
  let start = Math.max(0, Math.min(span.start, text.length));
  let end = Math.max(start, Math.min(span.end, text.length));
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  if (start === end) return null;
  if (isWord(text[start])) while (isWord(text[start - 1])) start--;
  if (isWord(text[end - 1])) while (isWord(text[end])) end++;
  // Nunca partir un carácter de dos unidades.
  if (/[\uDC00-\uDFFF]/.test(text[start])) start--;
  if (/[\uD800-\uDBFF]/.test(text[end - 1])) end++;
  return { start, end };
}

/** Texto plano para comparar, con la posición original de cada carácter. Ignora signos, tildes y saltos. */
function fold(text: string): { s: string; at: number[] } {
  let s = "";
  const at: number[] = [];
  const cut = /-\s*\n\s*/y;
  for (let i = 0; i < text.length; ) {
    cut.lastIndex = i;
    const m = cut.exec(text);
    if (m) {
      i += m[0].length;
      continue;
    }
    const ch = String.fromCodePoint(text.codePointAt(i)!);
    const plain = ch.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
    if (/\p{M}/u.test(ch)) {
      // Tilde suelta: no separa palabras.
    } else {
      for (const c of plain) {
        const out = WORD.test(c) ? c : " ";
        if (out === " " && (s === "" || s.endsWith(" "))) continue;
        for (let k = 0; k < out.length; k++) at.push(i);
        s += out;
      }
    }
    i += ch.length;
  }
  return { s, at };
}

/** Dónde está una cita en el texto, con el mismo criterio flexible con el que se verificó (o más). */
export function locateQuote(text: string, quote: string): Span | null {
  const t = fold(text);
  const q = fold(quote).s.trim();
  if (!q) return null;
  const padded = ` ${t.s} `;
  const whole = padded.indexOf(` ${q} `);
  const i = whole >= 0 ? whole : t.s.indexOf(q);
  if (i < 0) return null;
  const last = t.at[i + q.length - 1];
  return { start: t.at[i], end: last + (text.codePointAt(last)! > 0xffff ? 2 : 1) };
}

/** Posición actual de un subrayado: la guardada o, si el texto cambió, donde esté ahora su frase. */
export function anchor(text: string, h: { start_at: number; end_at: number; quote: string }): Span | null {
  const start = fromCodePoints(text, h.start_at);
  const end = fromCodePoints(text, h.end_at);
  return text.slice(start, end) === h.quote ? { start, end } : locateQuote(text, h.quote);
}

/** Un fragmento como se lee: sin guiones de corte ni saltos de línea del PDF. */
export function readable(s: string): string {
  return s.replace(/(\p{L})-\s*\n\s*(?=\p{Ll})/gu, "$1").replace(/\s+/g, " ").trim();
}

const BULLET = /^\s*(?:[•▪◦‣·*–—-]\s|\d{1,3}[.)]\s|\p{L}\)\s)/u;

/**
 * Saltos de línea que se conservan al mostrar. Un PDF corta cada renglón: los que solo son ajuste de línea
 * se muestran como espacio para que el párrafo se adapte a la pantalla. Con reflow = false se conservan todos.
 */
export function hardBreaks(text: string, reflow: boolean): Set<number> {
  const out = new Set<number>();
  const lines = text.split("\n");
  const lengths = lines.map((l) => l.trim().length).filter((n) => n > 0).sort((a, b) => a - b);
  const usual = lengths[Math.floor(lengths.length * 0.8)] ?? 0;
  let at = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    at += lines[i].length;
    const line = lines[i].trim();
    const next = lines[i + 1];
    const endsParagraph = /[.:;?!…»”"]$/.test(line) && line.length < usual * 0.9;
    if (!reflow || usual > 160 || !line || !next.trim() || line.length < usual * 0.65 || endsParagraph || BULLET.test(next)) out.add(at);
    at += 1;
  }
  return out;
}

/** Abreviaturas habituales tras las que un punto no cierra la oración. */
const ABBREV = /(?:^|[\s(])(?:\p{Lu}|dr|dra|sr|sra|prof|ej|p|pp|pág|págs|fig|figs|cap|art|núm|vol|ed|vs|etc|aprox|al)\.$/iu;

/** Oraciones de la página, sin huecos entre ellas: para subrayar tocando. */
export function sentences(text: string, breaks: Set<number>): Span[] {
  const out: Span[] = [];
  let start = 0;
  const close = (end: number) => {
    if (end > start) out.push({ start, end });
    start = end;
  };
  for (let i = 0; i < text.length; i++) {
    if (breaks.has(i)) {
      close(i + 1);
      continue;
    }
    if (!/[.?!…]/.test(text[i])) continue;
    const m = /^[.?!…]+["»”')\]]*\s+(?=[\p{Lu}\p{N}¿¡"«“(])/u.exec(text.slice(i, i + 60));
    if (!m || (text[i] === "." && ABBREV.test(text.slice(Math.max(start, i - 8), i + 1)))) continue;
    close(i + m[0].length);
    i = start - 1;
  }
  close(text.length);
  return out;
}

/** Corta [from, to) en todos los límites de los tramos dados. */
export function slices(from: number, to: number, spans: Span[]): Span[] {
  const cuts = new Set([from, to]);
  for (const s of spans) for (const c of [s.start, s.end]) if (c > from && c < to) cuts.add(c);
  const at = [...cuts].sort((a, b) => a - b);
  return at.slice(1).map((end, i) => ({ start: at[i], end }));
}

export const covers = (s: Span, inner: Span) => s.start <= inner.start && s.end >= inner.end;

/** Palabras de un fragmento para «Completar la frase»: las que se tocan quedan como hueco. */
export function clozeCard(quote: string, hidden: Set<number>): { front: string; back: string } {
  const words = readable(quote).split(" ");
  const front: string[] = [];
  const back: string[] = [];
  words.forEach((w, i) => {
    if (!hidden.has(i)) {
      front.push(w);
      return;
    }
    const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u.exec(w)!;
    const word = m[2] || w;
    if (hidden.has(i - 1)) {
      // Palabras seguidas forman un solo hueco.
      back[back.length - 1] += ` ${word}`;
      front[front.length - 1] = front[front.length - 1].replace(/_____.*$/, `_____${m[2] ? m[3] : ""}`);
    } else {
      back.push(word);
      front.push(m[2] ? `${m[1]}_____${m[3]}` : "_____");
    }
  });
  return { front: front.join(" "), back: back.join("; ") };
}

/** Pregunta de partida cuando el fragmento define algo («La nefrona es…»); "" si no está claro. */
export function suggestQuestion(quote: string): string {
  const m = /^(?:(el|la|los|las|un|una)\s+)?([\p{L}\p{N}][\p{L}\p{N}\s-]{1,50}?)\s+(es|son|se define como|se definen como|consiste en|consisten en)\s+\S/iu.exec(readable(quote));
  if (!m || m[2].split(" ").length > 6) return "";
  const plural = /^(son|se definen|consisten)/i.test(m[3]);
  // La mayúscula inicial es de la oración, salvo siglas.
  const art = m[1] ? `${m[1].toLowerCase()} ` : "";
  const name = m[1] || /^\p{Lu}{2}/u.test(m[2]) ? m[2] : m[2][0].toLowerCase() + m[2].slice(1);
  return `¿Qué ${plural ? "son" : "es"} ${art}${name}?`;
}

/** Mensaje de partida para el tutor. Se queda en el cuadro: enviarlo es decisión del estudiante. */
export function tutorDraft(h: { quote: string; note: string; page: number }, fileName: string, max: number): string {
  const intro = `Explícame este fragmento de «${fileName}», página ${h.page}:\n`;
  const note = h.note.trim() ? `\nMi nota: ${readable(h.note).slice(0, 400)}` : "";
  const quote = readable(h.quote);
  const room = max - intro.length - note.length - 3;
  return `${intro}«${quote.length > room ? `${quote.slice(0, room - 1)}…` : quote}»${note}`;
}
