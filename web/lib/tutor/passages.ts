/** Qué páginas ve el modelo: lo más relevante para la pregunta y lo que el estudiante ya tiene delante. */
import type { MaterialKind, SourcePage } from "../study/core/types";

/** Trozo de chunks con su puntuación (0 = relleno, no coincide con la pregunta). */
export type TutorChunk = {
  id: string;
  upload_id: string;
  kind: MaterialKind;
  page_start: number;
  page_end: number;
  content: string;
  score: number;
  /** Si se pidió por una página concreta, solo se envía esa. */
  only_page?: number;
};
export type PageRef = { upload_id: string; page: number };
export type PageText = PageRef & { content: string };

/** Unos 9000 tokens: cabe en cualquier modelo y mantiene corta la espera. */
export const MAX_CONTEXT_CHARS = 36_000;
/** Resultados de la búsqueda que siempre van por delante de las páginas ya citadas (cambio de tema). */
const FIRST_HITS = 3;
/**
 * Separa fragmentos no contiguos de una página. Es una palabra, no signos: el verificador ignora la
 * puntuación, y sin ella daría por literal una cita que salta de un fragmento a otro.
 */
const GAP = "\n[fragmentoomitido]\n";

const key = (r: PageRef) => `${r.upload_id}#${r.page}`;

/** Primero los mejores resultados, luego las páginas fijadas y al final el resto. */
export function prioritize(found: TutorChunk[], pinned: TutorChunk[]): TutorChunk[] {
  const hits = found.filter((c) => c.score > 0).slice(0, FIRST_HITS);
  return [...hits, ...pinned, ...found.filter((c) => !hits.includes(c))];
}

/** Páginas cuyo texto hace falta para repartir un trozo que abarca varias (la cita necesita su página exacta). */
export function pagesToLoad(chunks: TutorChunk[]): PageRef[] {
  const out = new Map<string, PageRef>();
  for (const c of chunks) {
    if (c.page_end === c.page_start) continue;
    for (let page = c.page_start; page <= c.page_end; page++) out.set(key({ upload_id: c.upload_id, page }), { upload_id: c.upload_id, page });
  }
  return [...out.values()];
}

/**
 * Reparte el contenido de un trozo entre sus páginas. La ingesta une las páginas con una línea en
 * blanco, así que cada una empieza donde aparece su comienzo; si no aparece (texto reprocesado) se
 * usa la página entera.
 */
export function splitByPage(c: TutorChunk, pageText: (page: number) => string): { page: number; text: string }[] {
  if (c.page_start === c.page_end) return [{ page: c.page_start, text: c.content }];
  const starts: { page: number; at: number }[] = [{ page: c.page_start, at: 0 }];
  for (let page = c.page_start + 1; page <= c.page_end; page++) {
    const text = pageText(page).trim();
    if (!text) continue;
    const from = starts[starts.length - 1].at;
    let at = c.content.indexOf(`\n\n${text.slice(0, 60)}`, from);
    // La última página puede entrar con menos de 60 caracteres.
    if (at < 0) {
      const tail = c.content.lastIndexOf("\n\n");
      if (tail >= from && text.startsWith(c.content.slice(tail + 2))) at = tail;
    }
    if (at < 0) return Array.from({ length: c.page_end - c.page_start + 1 }, (_, i) => ({ page: c.page_start + i, text: pageText(c.page_start + i) }));
    starts.push({ page, at });
  }
  return starts.map((s, i) => ({ page: s.page, text: c.content.slice(s.at, starts[i + 1]?.at).trim() }));
}

/**
 * Convierte trozos (ya en orden de prioridad) en páginas citables sin pasar de maxChars. Los
 * fragmentos de una misma página se unen; si uno no cabe se prueba con el siguiente, más corto.
 */
export function buildPassages(chunks: TutorChunk[], texts: PageText[], maxChars = MAX_CONTEXT_CHARS): SourcePage[] {
  const byKey = new Map(texts.map((t) => [key(t), t.content]));
  const pages = new Map<string, SourcePage>();
  let size = 0;
  for (const c of chunks) {
    for (const part of splitByPage(c, (page) => byKey.get(key({ upload_id: c.upload_id, page })) ?? "")) {
      if (c.only_page !== undefined && part.page !== c.only_page) continue;
      const k = key({ upload_id: c.upload_id, page: part.page });
      const prev = pages.get(k)?.text;
      if (!part.text.trim() || prev?.includes(part.text)) continue;
      const text = prev === undefined || part.text.includes(prev) ? part.text : `${prev}${GAP}${part.text}`;
      const grow = text.length - (prev?.length ?? 0);
      if (size + grow > maxChars && pages.size > 0) continue;
      pages.set(k, { sourceId: c.upload_id, kind: c.kind, page: part.page, text });
      size += grow;
    }
  }
  return [...pages.values()];
}
