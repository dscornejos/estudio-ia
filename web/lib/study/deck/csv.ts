/** CSV, TSV y el texto que exporta Anki (con cabeceras #separator, #html, #tags column…). */
import { cleanTags, DeckBuilder, htmlToText, MAX_RAW_FIELD, tidy, type DeckReport, type Dropped } from "./text";

/** Filas de un texto delimitado, con comillas dobles al estilo CSV (una celda puede tener varias líneas). */
export function parseDelimited(text: string, delimiter: string, maxRows = 50_000): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let i = 0;
  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };
  while (i < text.length && rows.length < maxRows) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) endCell();
    else if (ch === "\n") endRow();
    else if (ch !== "\r") cell += ch;
    i++;
  }
  if (cell !== "" || row.length) endRow();
  return rows;
}

/** El separador que más aparece en las primeras líneas, fuera de comillas. */
export function detectDelimiter(text: string): string {
  const counts: Record<string, number> = { "\t": 0, ";": 0, ",": 0 };
  let quoted = false;
  let lines = 0;
  for (let i = 0; i < text.length && lines < 20; i++) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "\n") lines++;
    else if (!quoted && ch in counts) counts[ch]++;
  }
  // El tabulador casi nunca aparece dentro de una frase; la coma, a menudo.
  if (counts["\t"] > 0) return "\t";
  return counts[";"] > 0 && counts[";"] >= counts[","] / 2 ? ";" : ",";
}

const FRONT = /^(front|anverso|frente|pregunta|question|t[eé]rmino|term)$/i;
const BACK = /^(back|reverso|dorso|respuesta|answer|definici[oó]n|definition)$/i;
const TAGS = /^(tags?|etiquetas?)$/i;
const SEPARATORS: Record<string, string> = { tab: "\t", comma: ",", semicolon: ";", pipe: "|", space: " " };

/** Comilla que la exportación antepone para que una hoja de cálculo no lo tome por una fórmula. */
const unguard = (s: string) => (/^'[=+\-@]/.test(s) ? s.slice(1) : s);

/** Con una cabecera reconocible manda ella, aunque las celdas traigan tabuladores. */
function headerDelimiter(text: string): string | null {
  const line = text.slice(0, text.indexOf("\n") >>> 0).replace(/\r$/, "");
  return ["\t", ";", ","].find((d) => {
    const cells = line.split(d).map((c) => c.trim().replace(/^"|"$/g, ""));
    return cells.some((c) => FRONT.test(c)) && cells.some((c) => BACK.test(c));
  }) ?? null;
}

export function parseTextDeck(source: string, fileName = ""): DeckReport {
  let text = source.replace(/^\ufeff/, "");
  const meta: Record<string, string> = {};
  while (text.startsWith("#")) {
    const end = text.indexOf("\n");
    const line = (end < 0 ? text : text.slice(0, end)).replace(/\r$/, "");
    const m = /^#([a-z ]+):(.*)$/i.exec(line);
    if (!m) break;
    meta[m[1].toLowerCase()] = m[2];
    text = end < 0 ? "" : text.slice(end + 1);
  }
  const separator = meta.separator;
  const delimiter = separator
    ? (SEPARATORS[separator.trim().toLowerCase()] ?? separator[0])
    : /\.tsv$/i.test(fileName) ? "\t" : (headerDelimiter(text) ?? detectDelimiter(text));
  const own = text.startsWith(CSV_HEADER.slice(1).trimEnd());
  const rows = parseDelimited(text, delimiter);

  // Columnas que no son contenido (Anki las numera desde 1).
  const column = (name: string) => (meta[name] ? Number(meta[name].trim()) - 1 : -1);
  const tagColumn = column("tags column");
  const deckColumn = column("deck column");
  const special = new Set([tagColumn, deckColumn, column("notetype column"), column("guid column")]);
  const html = meta.html?.trim().toLowerCase() === "true";
  const globalTags = [...(meta.tags?.trim().split(" ") ?? []), meta.deck?.trim().replaceAll("::", " · ") ?? ""];

  let front = -1;
  let back = -1;
  let tags = tagColumn;
  const header = rows[0]?.map((c) => c.trim()) ?? [];
  const hf = header.findIndex((c) => FRONT.test(c));
  const hb = header.findIndex((c) => BACK.test(c));
  if (hf >= 0 && hb >= 0) {
    front = hf;
    back = hb;
    if (tags < 0) tags = header.findIndex((c) => TAGS.test(c));
    rows.shift();
  } else {
    const width = Math.max(2, ...rows.slice(0, 50).map((r) => r.length));
    [front = 0, back = 1] = Array.from({ length: width }, (_, i) => i).filter((i) => !special.has(i));
  }

  const deck = new DeckBuilder();
  const dropped: Dropped = { media: 0 };
  const read = (cell: string | undefined) => {
    const c = cell ?? "";
    if (c.length > MAX_RAW_FIELD) return "";
    return html ? htmlToText(c, dropped) : tidy(unguard(c));
  };
  for (const r of rows) {
    const rowTags = tags >= 0 ? (r[tags] ?? "").split(delimiter === ";" ? "," : /[ ;,]/) : [];
    const deckName = deckColumn >= 0 ? (r[deckColumn] ?? "").replaceAll("::", " · ") : "";
    // Las etiquetas de Anki se separan por espacios; una celda con comas permite etiquetas de varias palabras.
    // Nuestro CSV separa las etiquetas solo por comas: "dos palabras" es una.
    const rowList = tags >= 0 && !separator && (own || /,/.test(r[tags] ?? "")) ? (r[tags] ?? "").split(",") : rowTags;
    deck.add(read(r[front]), read(r[back]), cleanTags([deckName, ...rowList, ...globalTags]));
  }
  deck.report.media = dropped.media;
  return deck.report;
}

/** Texto de un archivo: UTF-8 o, si no lo es (Excel en Windows), Windows-1252. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export type ExportCard = { front: string; back: string; tags: string[]; topic: string | null };

const quote = (s: string, delimiter: string) => (s.includes(delimiter) || /["\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);

/** CSV para hojas de cálculo. Las celdas que empiezan como fórmula van precedidas de una comilla. */
export const CSV_HEADER = "\ufeffanverso,reverso,etiquetas,tema\r\n";
export function csvRow(c: ExportCard): string {
  const safe = (s: string) => quote(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s, ",");
  return `${[c.front, c.back, c.tags.join(", "), c.topic ?? ""].map(safe).join(",")}\r\n`;
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");

/** Texto que Anki importa solo (Archivo → Importar): tipo Básico, con mazo y etiquetas. */
export function ankiHeader(deck: string): string {
  const name = deck.replace(/[\r\n\t"]/g, " ").replace(/::/g, ":").trim() || "Estudiora";
  return `#separator:tab\n#html:true\n#notetype:Basic\n#deck:${name}\n#tags column:3\n`;
}

/** Anki exige \(…\) y \[…\] para las fórmulas: los $…$ de la app se traducen. */
const ankiMath = (s: string) =>
  s.replace(/\$\$([^$]+)\$\$/g, (_, f: string) => `\\[${f}\\]`).replace(/\$(?!\s)([^$\n]*[^$\s])\$(?!\d)/g, (_, f: string) => `\\(${f}\\)`);

export function ankiRow(c: ExportCard): string {
  const field = (s: string) => {
    const v = escapeHtml(ankiMath(s)).replaceAll("\t", " ");
    // Una línea que empieza por # sería un comentario para Anki.
    return v.startsWith("#") || v.includes('"') ? `"${v.replaceAll('"', '""')}"` : v;
  };
  const tags = [...c.tags, ...(c.topic ? [c.topic] : [])].map((t) => t.replace(/[\s"]+/g, "_"));
  return `${field(c.front)}\t${field(c.back)}\t${[...new Set(tags)].join(" ")}\n`;
}
