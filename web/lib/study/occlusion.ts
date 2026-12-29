/** Recuadros que tapan partes de una imagen: geometría y elección de rótulos. Puro, sin red. */
import { MIN_SIDE, shortId, type Region, type RegionProgress } from "./boards";
import { shuffle } from "./technique-material";

export type Box = { x: number; y: number; w: number; h: number };
const MIN = 0.015;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Recuadro entre dos puntos, en cualquier dirección y sin salirse de la imagen. */
export function boxBetween(ax: number, ay: number, bx: number, by: number): Box {
  const [x1, x2] = [clamp(Math.min(ax, bx), 0, 1), clamp(Math.max(ax, bx), 0, 1)];
  const [y1, y2] = [clamp(Math.min(ay, by), 0, 1), clamp(Math.max(ay, by), 0, 1)];
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Un toque sin arrastrar no cuenta como recuadro. */
export const isBox = (b: Box) => b.w >= MIN && b.h >= MIN;

export const moveBox = <T extends Box>(b: T, dx: number, dy: number): T => ({ ...b, x: clamp(b.x + dx, 0, 1 - b.w), y: clamp(b.y + dy, 0, 1 - b.h) });
export const resizeBox = <T extends Box>(b: T, dw: number, dh: number): T => ({ ...b, w: clamp(b.w + dw, MIN, 1 - b.x), h: clamp(b.h + dh, MIN, 1 - b.y) });

/** Fragmento de texto de una página, en proporción a ella. */
export type TextPiece = Box & { text: string };

const MAX_WORDS = 5;
const MAX_CHARS = 42;
const PAD = 0.15;

/**
 * Rótulos de una figura: trozos cortos de texto que no forman parte de un párrafo. Une los trozos vecinos
 * de una misma línea; una línea larga, o pegada por arriba o abajo a una larga, es texto corrido.
 */
export function findLabels(pieces: TextPiece[]): TextPiece[] {
  const lines: TextPiece[] = [];
  for (const p of pieces.filter((p) => p.text.trim() && p.w > 0 && p.h > 0).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const near = lines.find((l) => Math.abs(l.y + l.h / 2 - (p.y + p.h / 2)) < Math.min(l.h, p.h) * 0.5 && p.x - (l.x + l.w) < l.h * 0.9 && l.x - (p.x + p.w) < l.h * 0.9);
    if (!near) {
      lines.push({ ...p });
      continue;
    }
    const before = p.x < near.x;
    const gap = before ? near.x - (p.x + p.w) : p.x - (near.x + near.w);
    const glue = gap > near.h * 0.15 ? " " : "";
    const [x, y] = [Math.min(near.x, p.x), Math.min(near.y, p.y)];
    Object.assign(near, {
      text: before ? p.text + glue + near.text : near.text + glue + p.text,
      w: Math.max(near.x + near.w, p.x + p.w) - x,
      h: Math.max(near.y + near.h, p.y + p.h) - y,
      x,
      y,
    });
  }
  const tidy = lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim() }));
  const long = tidy.filter((l) => l.text.length > MAX_CHARS || l.text.split(" ").length > MAX_WORDS + 2);
  const overlapX = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0;
  const inParagraph = (l: TextPiece) => long.some((p) => p !== l && overlapX(l, p) && Math.abs(l.y - p.y) < Math.max(l.h, p.h) * 2);
  return tidy.filter((l) => /\p{L}{2}|\d/u.test(l.text) && l.text.length <= MAX_CHARS && l.text.split(" ").length <= MAX_WORDS && !inParagraph(l));
}

/** Pasa un rótulo a recuadro, con un margen para que no asomen las letras. */
export function labelRegion(l: TextPiece): Region {
  const pad = l.h * PAD;
  const b = boxBetween(l.x - pad, l.y - pad, l.x + l.w + pad, l.y + l.h + pad);
  // Letra diminuta en un pliego enorme: por debajo del mínimo se rechazaría la lámina entera.
  return { id: shortId(), label: l.text.replace(/^[\s.,;:()\-–]+|[\s.,;:(\-–]+$/g, ""), ...b, w: Math.max(b.w, MIN_SIDE), h: Math.max(b.h, MIN_SIDE) };
}

/** Lo que queda dentro del recorte, con sus medidas respecto a él. */
export function cropPieces(pieces: TextPiece[], crop: Box): TextPiece[] {
  return pieces
    .filter((p) => p.x >= crop.x - 0.002 && p.y >= crop.y - 0.002 && p.x + p.w <= crop.x + crop.w + 0.002 && p.y + p.h <= crop.y + crop.h + 0.002)
    .map((p) => ({ ...p, x: (p.x - crop.x) / crop.w, y: (p.y - crop.y) / crop.h, w: p.w / crop.w, h: p.h / crop.h }));
}

export const PER_SESSION = 20;
const scoreOf = (p: RegionProgress, r: Region) => p[r.id]?.score ?? -0.5;

/** Recuadros por firmar: los que nunca salieron bien. */
export const pendingRegions = (regions: Region[], p: RegionProgress) => regions.filter((r) => scoreOf(p, r) < 1).length;

/** Orden de una sesión: primero lo nuevo y lo fallado; luego lo que hace más que no se ve. */
export function sessionRegions(regions: Region[], p: RegionProgress, random?: () => number): Region[] {
  const picked = shuffle(regions, random)
    .sort((a, b) => scoreOf(p, a) - scoreOf(p, b) || (p[a.id]?.at ?? "").localeCompare(p[b.id]?.at ?? ""))
    .slice(0, PER_SESSION);
  return shuffle(picked, random);
}
