/**
 * Proveedor y modelos de la pasarela LLM. Se configuran por entorno para poder cambiar
 * de proveedor o de modelo sin tocar código. Elegir un modelo más barato es decisión de Diego (P-011).
 */
export type LlmProvider = "anthropic" | "gemini";

/** Modelo por defecto de cada proveedor. gemini-3.5-flash tiene nivel gratuito (ai.google.dev/gemini-api/docs/pricing). */
export const DEFAULT_MODELS: Record<LlmProvider, string> = {
  anthropic: "claude-opus-5-5",
  gemini: "gemini-3.5-flash",
};
export const DEFAULT_MODEL = DEFAULT_MODELS.anthropic;

/** Variable con la credencial de cada proveedor. */
export const PROVIDER_KEY: Record<LlmProvider, "ANTHROPIC_API_KEY" | "GEMINI_API_KEY"> = {
  anthropic: "ANTHROPIC_API_KEY",
  gemini: "GEMINI_API_KEY",
};

/** LLM_PROVIDER=gemini elige Gemini; vacío o cualquier otro valor, Claude. */
export function llmProvider(env: Record<string, string | undefined> = process.env): LlmProvider {
  return env.LLM_PROVIDER?.trim().toLowerCase() === "gemini" ? "gemini" : "anthropic";
}

export type ModelRoles = {
  /** Generación de flashcards, simulacros y ejercicios. */
  generation: string;
  /** Clasificación de la materia y plan de estudio. */
  planning: string;
};

export function modelRoles(env: Record<string, string | undefined> = process.env): ModelRoles {
  const fallback = DEFAULT_MODELS[llmProvider(env)];
  return {
    generation: env.LLM_GENERATION_MODEL || fallback,
    planning: env.LLM_PLANNING_MODEL || fallback,
  };
}

/**
 * Modelos de respaldo, en orden: se usan si el principal agotó su cuota diaria o está saturado. Gemini
 * limita por modelo, así que otro modelo tiene su propia cuota. LLM_FALLBACK_MODEL: lista separada por
 * comas; "ninguno" lo desactiva. Claude ya tiene su respaldo del lado del servidor.
 */
export function fallbackModels(env: Record<string, string | undefined> = process.env): string[] {
  if (llmProvider(env) !== "gemini") return [];
  const raw = env.LLM_FALLBACK_MODEL?.trim() || "gemini-3.5-flash-lite";
  return raw.toLowerCase() === "ninguno" ? [] : raw.split(",").map((m) => m.trim()).filter(Boolean);
}
