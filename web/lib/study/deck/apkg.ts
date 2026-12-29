/**
 * Lee un mazo de Anki (.apkg o .colpkg) en el navegador: un zip con la colección en SQLite, comprimida
 * con zstd en las versiones recientes. Solo se abre la colección; imágenes y audios ni se descomprimen.
 * El calendario de repaso de Anki no se importa.
 */
import { unzipSync } from "fflate";
import { Decompress } from "fzstd";
import { SqliteReader } from "./sqlite";
import { DeckBuilder, htmlToText, MAX_RAW_FIELD, type DeckReport, type Dropped } from "./text";

export class DeckError extends Error {}

const MAX_COLLECTION = 120 * 1024 * 1024;
const MAX_NOTES = 50_000;
/** De la más nueva a la antigua: un paquete moderno trae además una antigua que solo pide actualizar Anki. */
const NAMES = ["collection.anki21b", "collection.anki21", "collection.anki2"];

function unzstd(data: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let size = 0;
  const stream = new Decompress((chunk) => {
    size += chunk.length;
    if (size > MAX_COLLECTION) throw new DeckError("El mazo es demasiado grande.");
    parts.push(chunk.slice());
  });
  // A trozos, para cortar una bomba de compresión antes de reservar todo lo que anuncia.
  for (let i = 0; i < data.length; i += 65536) stream.push(data.subarray(i, i + 65536), i + 65536 >= data.length);
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function collection(bytes: Uint8Array): Uint8Array {
  const found: Record<string, number> = {};
  unzipSync(bytes, {
    filter: (f) => {
      if (NAMES.includes(f.name)) found[f.name] = f.originalSize;
      return false;
    },
  });
  const name = NAMES.find((n) => n in found);
  if (!name) throw new DeckError("El archivo no parece un mazo de Anki.");
  if (found[name] > MAX_COLLECTION) throw new DeckError("El mazo es demasiado grande.");
  const data = unzipSync(bytes, { filter: (f) => f.name === name })[name];
  return name.endsWith("b") ? unzstd(data) : data;
}

/** Nombres de los mazos por id. En el esquema nuevo están en su tabla; en el antiguo, en col.decks (JSON). */
function deckNames(db: SqliteReader): Map<number, string> {
  const names = new Map<number, string>();
  if (db.has("decks")) {
    for (const r of db.rows("decks", 5000)) if (typeof r.values[1] === "string") names.set(r.rowid, r.values[1].replaceAll("\x1f", " · "));
    return names;
  }
  const json = [...db.rows("col", 1)][0]?.values[10];
  if (typeof json !== "string" || !json) return names;
  try {
    for (const [id, deck] of Object.entries(JSON.parse(json) as Record<string, { name?: unknown }>)) {
      if (typeof deck?.name === "string") names.set(Number(id), deck.name.replaceAll("::", " · "));
    }
  } catch {
    // Sin nombres de mazo se importa igual, solo sin esa etiqueta.
  }
  return names;
}

type Gap = { from: number; to: number; n: number; answer: string; hint: string };

/** Los {{cN::respuesta::pista}} del texto, en una sola pasada (sin expresiones que retrocedan). */
function gaps(text: string): Gap[] {
  const out: Gap[] = [];
  const open = /\{\{c(\d{1,3})::/g;
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const end = text.indexOf("}}", open.lastIndex);
    // Sin cierre aquí, tampoco lo habrá más adelante.
    if (end < 0) break;
    const inner = text.slice(open.lastIndex, end);
    const cut = inner.indexOf("::");
    out.push({ from: m.index, to: end + 2, n: Number(m[1]), answer: cut < 0 ? inner : inner.slice(0, cut), hint: cut < 0 ? "" : inner.slice(cut + 2) });
    open.lastIndex = end + 2;
  }
  return out;
}

/** Una tarjeta por número de hueco: el suyo se tapa (con su pista) y los demás se leen. */
export function clozeCards(text: string): { front: string; back: string }[] {
  const found = gaps(text);
  const numbers = [...new Set(found.map((g) => g.n))].sort((a, b) => a - b).slice(0, 50);
  return numbers.map((n) => {
    let front = "";
    let at = 0;
    const hidden: string[] = [];
    for (const g of found) {
      front += text.slice(at, g.from) + (g.n === n ? `[${g.hint || "…"}]` : g.answer);
      if (g.n === n) hidden.push(g.answer);
      at = g.to;
    }
    return { front: front + text.slice(at), back: hidden.join(", ") };
  });
}

export function parseApkg(bytes: Uint8Array): DeckReport {
  let db: SqliteReader;
  const deck = new DeckBuilder();
  const dropped: Dropped = { media: 0 };
  try {
    db = new SqliteReader(collection(bytes));
    if (!db.has("notes")) throw new DeckError("El mazo no tiene notas.");
    const names = deckNames(db);
    // cards: id, nid, did, ord, …
    const cards = new Map<number, { deck: number; ords: Set<number> }>();
    for (const r of db.rows("cards", MAX_NOTES * 4)) {
      const [, nid, did, ord] = r.values;
      if (typeof nid !== "number") continue;
      const c = cards.get(nid) ?? { deck: Number(did), ords: new Set<number>() };
      c.ords.add(Number(ord));
      cards.set(nid, c);
    }
    // notes: id, guid, mid, mod, usn, tags, flds, …
    for (const note of db.rows("notes", MAX_NOTES)) {
      if (deck.report.limited) break;
      const [, , , , , tagText, flds] = note.values;
      if (typeof flds !== "string" || flds.length > MAX_RAW_FIELD || flds.includes("::image-occlusion:")) {
        deck.report.skipped++;
        continue;
      }
      const fields = flds.split("\x1f").map((f) => htmlToText(f, dropped));
      const info = cards.get(note.rowid);
      const name = info ? (names.get(info.deck) ?? "") : "";
      const tags = [name === "Default" ? "" : name, ...(typeof tagText === "string" ? tagText.trim().split(/\s+/) : [])];
      const rest = fields.slice(1).filter(Boolean).join("\n\n");
      const cloze = clozeCards(fields[0]);
      if (cloze.length) {
        for (const c of cloze) deck.add(c.front, rest ? `${c.back}\n\n${rest}` : c.back, tags);
        continue;
      }
      deck.add(fields[0], rest, tags);
      // Dos tarjetas por nota sin huecos es el tipo "Básico (y tarjeta invertida)".
      if (info?.ords.has(1) && fields.length === 2) deck.add(fields[1], fields[0], tags);
    }
  } catch (e) {
    if (e instanceof DeckError) throw e;
    throw new DeckError("No se pudo leer el mazo: el archivo está dañado.");
  }
  deck.report.media = dropped.media;
  return deck.report;
}
