/**
 * Deduplicación de ítems casi idénticos (misma pregunta con otras palabras). El modelo, al pedir
 * muchos ítems por bloque o al generar de nuevo sobre el mismo material, repite conceptos.
 * Compara el anverso por solapamiento de palabras (Jaccard); sin red ni modelo.
 */

const STOP = new Set(["el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del", "al", "en", "y", "o", "que", "es", "se", "por", "para", "con", "su", "sus", "lo", "como", "cual", "cuales", "son"]);

/** Palabras significativas: minúsculas, sin tildes ni signos, sin conectores. */
export function significantWords(text: string): Set<string> {
  const words = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => (w.length > 1 || /\d/.test(w)) && !STOP.has(w))
    // Plural ingenuo: "mitocondrias" y "mitocondria" cuentan como la misma palabra.
    .map((w) => (w.length > 4 ? w.replace(/(es|s)$/, "") : w));
  return new Set(words);
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Dos ítems son duplicados si sus anversos casi coinciden, o si coinciden bastante y la respuesta es la misma. */
export function isNearDuplicate(
  a: { front: string; back: string },
  b: { front: string; back: string },
): boolean {
  const fa = significantWords(a.front);
  const fb = significantWords(b.front);
  const front = jaccard(fa, fb);
  if (front >= 0.8) return true;
  return front >= 0.45 && jaccard(significantWords(a.back), significantWords(b.back)) >= 0.8;
}

/** Conserva el primero de cada grupo de duplicados (y descarta los que ya existen en `existing`). */
export function dedupeItems<T extends { front: string; back: string }>(
  items: T[],
  existing: { front: string; back: string }[] = [],
): { kept: T[]; removed: number } {
  const seen: { front: string; back: string }[] = [...existing];
  const kept: T[] = [];
  for (const it of items) {
    if (seen.some((s) => isNearDuplicate(it, s))) continue;
    seen.push(it);
    kept.push(it);
  }
  return { kept, removed: items.length - kept.length };
}
