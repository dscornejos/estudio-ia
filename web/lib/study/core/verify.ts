/**
 * Gate de cero invención y de citas cortas:
 * - cada ítem cita una frase que existe de verdad en la página indicada (o se corrige la página);
 * - la cita tiene entre 5 y 50 palabras y ≤ 300 caracteres, y ningún texto del ítem copia > 50 palabras seguidas
 *   del material (REQ-032).
 */
import { docAliases, type DocAliases } from "./pages";
import { cleanTopic } from "./topics";
import type { DiscardedItem, ItemSource, SourcePage, StudyItem } from "./types";

export const MIN_QUOTE_WORDS = 5;
/** Para dar por buena una cita hallada en OTRO documento se exige más evidencia. */
export const MIN_QUOTE_WORDS_OTHER_DOC = 8;
export const MAX_COPIED_WORDS = 50;
/** Tope del contrato de ítem (design_docs/api_contracts.md). */
export const MAX_QUOTE_CHARS = 300;

export function normalize(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/-\s*\n\s*/g, "") // palabras cortadas con guion al final de línea
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Clave para detectar opciones repetidas. Con números o fórmulas cuentan los signos: 1 y -1 son distintas. */
const optionKey = (s: string) => (/[\d$\\^=<>+]/.test(s) ? s.replace(/\s+/g, "") : normalize(s));

const words = (s: string) => (s ? s.split(" ") : []);

/** Ítem crudo tal como sale del modelo, antes de verificar. doc es el alias (d1...). */
export type RawItem = Omit<StudyItem, "source"> & { doc: string; page: number; quote: string };

type IndexedPage = { sourceId: string; page: number; norm: string };

export class SourceIndex {
  private readonly pages: IndexedPage[];
  private readonly byKey = new Map<string, IndexedPage>();
  private readonly shingles = new Set<string>();
  readonly aliases: DocAliases;

  constructor(pages: SourcePage[], aliases = docAliases(pages)) {
    this.aliases = aliases;
    this.pages = pages.map((p) => ({ sourceId: p.sourceId, page: p.page, norm: normalize(p.text) }));
    for (const p of this.pages) this.byKey.set(`${p.sourceId}#${p.page}`, p);
    // Shingles sobre el texto de cada documento en orden de página: detecta copias que cruzan páginas.
    const byDoc = new Map<string, IndexedPage[]>();
    for (const p of this.pages) byDoc.set(p.sourceId, [...(byDoc.get(p.sourceId) ?? []), p]);
    for (const docPages of byDoc.values()) {
      const w = docPages
        .sort((a, b) => a.page - b.page)
        .flatMap((p) => words(p.norm));
      for (let i = 0; i + MAX_COPIED_WORDS < w.length; i++) {
        this.shingles.add(w.slice(i, i + MAX_COPIED_WORDS + 1).join(" "));
      }
    }
  }

  /** true si el texto contiene más de MAX_COPIED_WORDS palabras seguidas idénticas al material. */
  copiesTooMuch(text: string): boolean {
    const w = words(normalize(text));
    for (let i = 0; i + MAX_COPIED_WORDS < w.length; i++) {
      if (this.shingles.has(w.slice(i, i + MAX_COPIED_WORDS + 1).join(" "))) return true;
    }
    return false;
  }

  /**
   * Busca la cita en la página dada; si no, en otras páginas del mismo documento; y solo si es
   * larga (≥ MIN_QUOTE_WORDS_OTHER_DOC) y aparece en un único lugar, en otro documento.
   */
  locate(sourceId: string | undefined, page: number, normQuote: string): IndexedPage | undefined {
    const has = (p: IndexedPage | undefined) => p !== undefined && ` ${p.norm} `.includes(` ${normQuote} `);
    const exact = sourceId ? this.byKey.get(`${sourceId}#${page}`) : undefined;
    if (has(exact)) return exact;
    const sameDoc = this.pages.find((p) => p.sourceId === sourceId && has(p));
    if (sameDoc) return sameDoc;
    if (words(normQuote).length < MIN_QUOTE_WORDS_OTHER_DOC) return undefined;
    const elsewhere = this.pages.filter((p) => has(p));
    return elsewhere.length === 1 ? elsewhere[0] : undefined;
  }
}

export function verifyItems(raw: RawItem[], index: SourceIndex): { ok: StudyItem[]; discarded: DiscardedItem[] } {
  const ok: StudyItem[] = [];
  const discarded: DiscardedItem[] = [];
  for (const it of raw) {
    const reject = (reason: DiscardedItem["reason"]) => discarded.push({ reason, type: it.type });
    const q = normalize(it.quote);
    const n = words(q).length;
    if (n < MIN_QUOTE_WORDS) {
      reject("cita_demasiado_corta");
      continue;
    }
    if (n > MAX_COPIED_WORDS || it.quote.trim().length > MAX_QUOTE_CHARS) {
      reject("cita_demasiado_larga");
      continue;
    }
    const options = it.options.map((o) => o.trim());
    const back = it.back.trim();
    if (
      it.type === "mcq" &&
      (options.length < 2 || new Set(options.map(optionKey)).size !== options.length || !options.includes(back))
    ) {
      reject("opciones_invalidas");
      continue;
    }
    const sourceId = index.aliases.toSource.get(it.doc);
    const found = index.locate(sourceId, it.page, q);
    if (!found) {
      reject("cita_no_encontrada");
      continue;
    }
    const content = [it.front, it.back, ...it.options, ...it.solution_steps, ...(it.option_notes ?? [])].join("\n");
    if (index.copiesTooMuch(content)) {
      reject("copia_textual_excesiva");
      continue;
    }
    const source: ItemSource = { source_id: found.sourceId, page: found.page, quote: it.quote.trim() };
    if (found.page !== it.page || found.sourceId !== sourceId) source.page_corrected_from = it.page;
    ok.push({
      type: it.type,
      format: it.format,
      origin: it.origin,
      front: it.front,
      back,
      options: it.type === "mcq" ? options : it.options,
      solution_steps: it.solution_steps,
      topic: cleanTopic(it.topic),
      // Una nota por opción o ninguna: desalineadas confundirían más que ayudar.
      ...(it.type === "mcq" && it.option_notes?.length === options.length ? { option_notes: it.option_notes } : {}),
      ...(it.difficulty ? { difficulty: it.difficulty } : {}),
      source,
    });
  }
  return { ok, discarded };
}
