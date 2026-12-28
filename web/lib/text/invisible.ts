/**
 * Quita caracteres que no se ven pero que el modelo sí lee: espacios de ancho cero, marcas de dirección,
 * guiones opcionales, etiquetas Unicode (U+E0000…) y selectores de variación suplementarios. Se usan para
 * esconder instrucciones en un documento o para romper el filtro de etiquetas. No toca U+200C/U+200D, que
 * el persa, varias lenguas de la India y los emoji necesitan.
 */
const INVISIBLE = /[\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

export function stripInvisible(text: string): string {
  return text.replace(INVISIBLE, "");
}
