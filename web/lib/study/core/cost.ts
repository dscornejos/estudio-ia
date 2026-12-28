/** Coste en llamadas al modelo. Sin dependencias: también lo usa la interfaz para avisar antes de generar. */
export const QUESTIONS_PER_CALL = 12;
/** Se pide un poco más de lo necesario porque el control de citas descarta algunas preguntas. */
export const ASK_FACTOR = 1.2;

/** Cuántas llamadas cuesta generar n preguntas (sin contar el plan ni la primera lectura del examen pasado). */
export function callsFor(count: number): number {
  return Math.ceil(Math.ceil(count * ASK_FACTOR) / QUESTIONS_PER_CALL);
}
