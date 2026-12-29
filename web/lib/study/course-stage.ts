/** En qué punto está el material de un curso. Regla pura, sin acceso a datos. */
export type CourseStage = "vacio" | "leyendo" | "fallido" | "listo";

const READING = ["pendiente", "recibido", "procesando"];

/**
 * made: plan, ejercicios o tarjetas que ya salieron del material; con ellos se puede estudiar aunque se borre.
 * Las tarjetas escritas a mano o importadas no cuentan: sin material no hay de qué generar.
 */
export function stageOf(statuses: string[], made: number): CourseStage {
  if (made > 0 || statuses.includes("listo")) return "listo";
  if (statuses.some((s) => READING.includes(s))) return "leyendo";
  return statuses.length > 0 ? "fallido" : "vacio";
}
