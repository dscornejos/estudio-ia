/**
 * Modelos usados por la pasarela LLM. Se configuran por entorno para poder cambiar
 * de modelo sin tocar código. Elegir un modelo más barato es decisión de Diego (P-011).
 */
export const DEFAULT_MODEL = "claude-opus-5-5";

export type ModelRoles = {
  /** Generación de flashcards, simulacros y ejercicios. */
  generation: string;
  /** Clasificación de la materia y plan de estudio. */
  planning: string;
};

export function modelRoles(env: Record<string, string | undefined> = process.env): ModelRoles {
  return {
    generation: env.LLM_GENERATION_MODEL || DEFAULT_MODEL,
    planning: env.LLM_PLANNING_MODEL || DEFAULT_MODEL,
  };
}
