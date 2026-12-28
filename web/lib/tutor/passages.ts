/** Qué páginas ve el modelo: las citadas antes o las del ítem de partida, y luego las más relevantes. */
import type { MaterialKind, SourcePage } from "../study/core/types";

/** Trozo de chunks con su puntuación (0 = relleno, no coincide con la pregunta). */
export type TutorChunk = { id: string; upload_id: string; kind: MaterialKind; page_start: number; page_end: number; content: string; score: number };
export type PageRef = { upload_id: string; page: number };
export type PageText = PageRef & { content: string };

/** Unos 8000 tokens: cabe en cualquier modelo y mantiene corta la espera. */
export const MAX_CONTEXT_CHARS = 30_000;

const key = (r: PageRef) => `${r.upload_id}#${r.page}`;

/** Páginas que hay que leer enteras: las de los trozos que abarcan más de una (la cita necesita su página exacta). */
export function pagesToLoad(chunks: TutorChunk[]): PageRef[] {
  const out = new Map<string, PageRef>();
  for (const c of chunks) {
    if (c.page_end === c.page_start) continue;
    for (let page = c.page_start; page <= c.page_end; page++) out.set(key({ upload_id: c.upload_id, page }), { upload_id: c.upload_id, page });
  }
  return [...out.values()];
}

/**
 * Convierte trozos (ya en orden de prioridad) en páginas citables sin pasar de maxChars. Dos trozos
 * de la misma página larga se unen; si uno no cabe se prueba con el siguiente, más corto.
 */
export function buildPassages(chunks: TutorChunk[], texts: PageText[], maxChars = MAX_CONTEXT_CHARS): SourcePage[] {
  const byKey = new Map(texts.map((t) => [key(t), t.content]));
  const pages = new Map<string, SourcePage>();
  const whole = new Set<string>();
  let size = 0;
  const add = (c: TutorChunk, page: number, text: string, isWhole: boolean) => {
    const k = key({ upload_id: c.upload_id, page });
    const prev = pages.get(k);
    if (!text.trim() || whole.has(k) || prev?.text.includes(text)) return;
    const next = prev && !isWhole ? `${prev.text}\n[…]\n${text}` : text;
    const grow = next.length - (prev?.text.length ?? 0);
    if (size + grow > maxChars && pages.size > 0) return;
    pages.set(k, { sourceId: c.upload_id, kind: c.kind, page, text: next });
    if (isWhole) whole.add(k);
    size += grow;
  };
  for (const c of chunks) {
    if (c.page_start === c.page_end) add(c, c.page_start, c.content, false);
    else for (let p = c.page_start; p <= c.page_end; p++) add(c, p, byKey.get(key({ upload_id: c.upload_id, page: p })) ?? "", true);
  }
  return [...pages.values()];
}
