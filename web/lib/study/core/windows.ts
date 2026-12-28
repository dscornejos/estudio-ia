/**
 * Qué parte del material se manda en cada llamada. Pocas llamadas grandes en vez de muchas pequeñas, y
 * siempre lo que todavía no tiene tarjetas: así cada generación avanza por el material.
 */
import { chunkPages, isEmptyPage } from "./pages";
import type { SourcePage } from "./types";

/** ~12 000 tokens: varias decenas de páginas de apuntes caben en una sola petición. */
export const WINDOW_CHARS = 48_000;

export const pageKey = (p: { sourceId: string; page: number }) => `${p.sourceId}#${p.page}`;

/** Índice o tabla de contenido: muchas líneas de puntos que terminan en un número de página. */
const isIndexPage = (p: SourcePage) => (p.text.match(/\.{4,}\s*\d+/g)?.length ?? 0) >= 5;

function byDocument(pages: SourcePage[]): SourcePage[][] {
  const docs = new Map<string, SourcePage[]>();
  for (const p of pages) docs.set(p.sourceId, [...(docs.get(p.sourceId) ?? []), p]);
  return [...docs.values()];
}

/** Bloques de páginas seguidas de un mismo documento. El sílabo y los índices solo se usan si no hay nada más. */
export function cardWindows(pages: SourcePage[], maxChars = WINDOW_CHARS): SourcePage[][] {
  const withText = pages.filter((p) => !isEmptyPage(p));
  const useful = withText.filter((p) => p.kind !== "syllabus" && !isIndexPage(p));
  return byDocument(useful.length ? useful : withText).flatMap((doc) => chunkPages(doc, maxChars));
}

/**
 * Los n bloques con menos tarjetas por carácter. A igualdad, se alternan los documentos y dentro de
 * cada uno se respeta el orden del material.
 */
export function pickWindows(windows: SourcePage[][], cardsPerPage: Map<string, number>, n: number): SourcePage[][] {
  const seen = new Map<string, number>();
  const ranked = windows.map((w, index) => {
    const doc = w[0].sourceId;
    const turn = seen.get(doc) ?? 0;
    seen.set(doc, turn + 1);
    const cards = w.reduce((s, p) => s + (cardsPerPage.get(pageKey(p)) ?? 0), 0);
    const chars = w.reduce((s, p) => s + p.text.length, 0);
    return { w, index, turn, density: cards / chars };
  });
  // Entre los que no tienen tarjetas, el turno cuenta desde el primero pendiente de cada documento.
  const pending = new Map<string, number>();
  for (const r of ranked) {
    if (r.density > 0) continue;
    const doc = r.w[0].sourceId;
    r.turn = pending.get(doc) ?? 0;
    pending.set(doc, r.turn + 1);
  }
  return ranked
    .sort((a, b) => a.density - b.density || a.turn - b.turn || a.index - b.index)
    .slice(0, n)
    .map((r) => r.w);
}

/** Muestra para reconocer la materia: el sílabo y luego las primeras páginas de cada documento, por turnos. */
export function planSample(pages: SourcePage[], maxChars = 16_000): SourcePage[] {
  const withText = pages.filter((p) => !isEmptyPage(p));
  const syllabus = withText.filter((p) => p.kind === "syllabus");
  const docs = byDocument(withText.filter((p) => p.kind !== "syllabus"));
  const ordered = [...syllabus];
  for (let i = 0; docs.some((d) => i < d.length); i++) for (const d of docs) if (i < d.length) ordered.push(d[i]);
  const sample: SourcePage[] = [];
  let left = maxChars;
  for (const p of ordered) {
    if (sample.length && p.text.length > left) break;
    sample.push(p.text.length > left ? { ...p, text: p.text.slice(0, left) } : p);
    left -= p.text.length;
  }
  return sample;
}
