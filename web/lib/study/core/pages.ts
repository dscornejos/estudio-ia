import { stripInvisible } from "../../text/invisible";
import type { SourcePage } from "./types";

/** Páginas con menos texto que esto se consideran vacías (escaneadas, portadas). */
export const MIN_PAGE_CHARS = 20;

export const isEmptyPage = (p: SourcePage) => p.text.trim().length < MIN_PAGE_CHARS;

/** Alias cortos (d1, d2...) por sourceId: ahorran tokens y no exponen ids internos al modelo. */
export type DocAliases = { toAlias: Map<string, string>; toSource: Map<string, string> };

export function docAliases(pages: SourcePage[]): DocAliases {
  const toAlias = new Map<string, string>();
  const toSource = new Map<string, string>();
  for (const p of pages) {
    if (toAlias.has(p.sourceId)) continue;
    const alias = `d${toAlias.size + 1}`;
    toAlias.set(p.sourceId, alias);
    toSource.set(alias, p.sourceId);
  }
  return { toAlias, toSource };
}

const KIND_LABEL: Record<SourcePage["kind"], string> = {
  notes: "apuntes",
  book: "libro",
  syllabus: "silabo",
  past_exam: "examen_pasado",
};

/**
 * Neutraliza etiquetas que imiten el delimitador: el material no puede cerrar su propia
 * <pagina> ni abrir un <contexto> e inyectar texto fuera de ella (REQ-036). Antes quita los caracteres
 * invisibles, que servirían para partir la etiqueta o esconder instrucciones.
 */
export function neutralizeTags(text: string): string {
  return stripInvisible(text).replace(/[<＜][\s\u200C\u200D]*(\/?)[\s\u200C\u200D]*(pagina|contexto)/gi, "‹$1$2");
}

export function renderPages(pages: SourcePage[], aliases: DocAliases): string {
  return pages
    .map(
      (p) =>
        `<pagina doc="${aliases.toAlias.get(p.sourceId)}" n="${p.page}" tipo="${KIND_LABEL[p.kind]}">\n` +
        `${neutralizeTags(p.text)}\n</pagina>`,
    )
    .join("\n");
}

/** Agrupa páginas con texto en bloques de ~maxChars sin partir páginas, en orden. */
export function chunkPages(pages: SourcePage[], maxChars = 24_000): SourcePage[][] {
  const chunks: SourcePage[][] = [];
  let current: SourcePage[] = [];
  let size = 0;
  for (const p of pages) {
    if (isEmptyPage(p)) continue;
    if (current.length && size + p.text.length > maxChars) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(p);
    size += p.text.length;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

/** Muestra para clasificar: primeras páginas con texto hasta ~maxChars, priorizando el sílabo. */
export function classificationSample(pages: SourcePage[], maxChars = 12_000): SourcePage[] {
  const withText = pages.filter((p) => !isEmptyPage(p));
  const ordered = [...withText.filter((p) => p.kind === "syllabus"), ...withText.filter((p) => p.kind !== "syllabus")];
  const sample: SourcePage[] = [];
  let size = 0;
  for (const p of ordered) {
    if (sample.length && size + p.text.length > maxChars) break;
    sample.push(p);
    size += p.text.length;
  }
  return sample;
}
