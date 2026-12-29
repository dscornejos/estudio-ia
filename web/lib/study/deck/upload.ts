import type { NewCard } from "./text";
import { BATCH } from "./schemas";

/** Tope de cada petición, por debajo del que acepta la API (1 MB). */
const MAX_BYTES = 700 * 1024;

/** Parte las tarjetas en lotes que caben en una petición. */
export function batches(cards: NewCard[]): NewCard[][] {
  const out: NewCard[][] = [];
  const encoder = new TextEncoder();
  let size = 0;
  for (const card of cards) {
    const bytes = encoder.encode(JSON.stringify(card)).length + 1;
    const last = out[out.length - 1];
    if (!last || last.length >= BATCH || size + bytes > MAX_BYTES) {
      out.push([card]);
      size = bytes;
    } else {
      last.push(card);
      size += bytes;
    }
  }
  return out;
}
