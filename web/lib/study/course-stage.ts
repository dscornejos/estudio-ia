/** En qué punto del arranque está un curso. Regla pura, sin acceso a datos. */
export type CourseStage = "vacio" | "leyendo" | "fallido" | "listo";

const READING = ["pendiente", "recibido", "procesando"];

/** items: tarjetas y ejercicios que ya existen; con ellos se puede estudiar aunque se borre el material. */
export function stageOf(statuses: string[], items: number): CourseStage {
  if (items > 0 || statuses.includes("listo")) return "listo";
  if (statuses.some((s) => READING.includes(s))) return "leyendo";
  return statuses.length > 0 ? "fallido" : "vacio";
}
