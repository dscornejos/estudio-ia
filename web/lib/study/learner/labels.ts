/** Textos del perfil para la interfaz. */
import type { Bucket, Cause, Difficulty } from "./profile";

export const CAUSE_LABELS: Record<Cause, string> = {
  no_sabia: "No me lo sabía",
  confundi: "Confundí dos cosas",
  procedimiento: "Fallé un paso",
  distraccion: "Leí o copié mal",
};
export const CAUSE_FINDING: Record<Cause, string> = {
  no_sabia: "Sobre todo fallas porque todavía no recuerdas el dato.",
  confundi: "Sobre todo fallas porque confundes ideas parecidas.",
  procedimiento: "Sobre todo fallas en un paso del procedimiento.",
  distraccion: "Sobre todo fallas por leer o copiar mal, no por no saber.",
};
export const BUCKET_LABELS: Record<Bucket, string> = {
  madrugada: "De madrugada",
  manana: "Por la mañana",
  tarde: "Por la tarde",
  noche: "Por la noche",
};
export const DIFFICULTY_NAMES: Record<Difficulty, string> = { basico: "fácil", intermedio: "media", avanzado: "difícil" };
export const pct = (n: number) => `${Math.round(n * 100)}%`;
