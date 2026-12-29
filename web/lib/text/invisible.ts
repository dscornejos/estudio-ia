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

/** Sin caracteres que la base rechaza: el nulo y las mitades sueltas de un par sustituto (un emoji cortado). */
export const wellFormed = (s: string): string => s.replace(/[\u0000\p{Surrogate}]/gu, "");

/**
 * JSON.parse con los textos limpios. El texto pegado desde un PDF puede traer nulos, un límite de largo puede
 * partir un emoji y el modelo a veces escribe \u0000: Postgres rechaza la fila entera por uno solo.
 */
export function parseCleanJson(text: string): unknown {
  return JSON.parse(text, (_key, value: unknown) => (typeof value === "string" ? wellFormed(value) : value));
}
