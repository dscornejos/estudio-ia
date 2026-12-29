/**
 * Preferencias de estudio de la cuenta. Opciones cerradas: al prompt solo llega texto fijo de este
 * archivo. Sin "server-only": lo usan el worker y los formularios.
 */
import { z } from "zod";
import { hintPrompt, type LearnerHint } from "./learner/hint";

export const DIFFICULTIES = ["automatico", "basico", "intermedio", "avanzado"] as const;
export const ANSWER_STYLES = ["breve", "equilibrado", "detallado"] as const;
export const FOCUSES = ["equilibrado", "memorizar", "comprender", "aplicar"] as const;
export const DAILY_CARDS = [10, 20, 30, 50, 100] as const;

export const preferencesSchema = z.object({
  difficulty: z.enum(DIFFICULTIES),
  answer_style: z.enum(ANSWER_STYLES),
  focus: z.enum(FOCUSES),
  daily_cards: z.coerce.number().int().min(5).max(100),
});

export type StudyPreferences = z.infer<typeof preferencesSchema>;

export const DEFAULT_PREFERENCES: StudyPreferences = {
  difficulty: "automatico",
  answer_style: "equilibrado",
  focus: "equilibrado",
  daily_cards: 30,
};

export const PREFERENCE_COLUMNS = "difficulty, answer_style, focus, daily_cards";

export const DIFFICULTY_LABELS: Record<StudyPreferences["difficulty"], string> = {
  automatico: "Según mi material",
  basico: "Básica: estoy empezando",
  intermedio: "Intermedia",
  avanzado: "Avanzada: quiero que me exija",
};
export const ANSWER_STYLE_LABELS: Record<StudyPreferences["answer_style"], string> = {
  breve: "Breves, directo al punto",
  equilibrado: "Equilibradas",
  detallado: "Detalladas, con el porqué",
};
export const FOCUS_LABELS: Record<StudyPreferences["focus"], string> = {
  equilibrado: "Un poco de todo",
  memorizar: "Memorizar datos y definiciones",
  comprender: "Comprender y explicar ideas",
  aplicar: "Aplicar en casos y problemas",
};

const DIFFICULTY_PROMPT: Record<StudyPreferences["difficulty"], string> = {
  automatico: "",
  basico: "dificultad básica: conceptos fundamentales, un solo paso por pregunta",
  intermedio: "dificultad intermedia: relaciona dos ideas cuando el material lo permita",
  avanzado: "dificultad avanzada: exige razonar en varios pasos y distinguir conceptos parecidos",
};
const STYLE_PROMPT: Record<StudyPreferences["answer_style"], string> = {
  breve: "respuestas muy breves, de una frase como máximo",
  equilibrado: "",
  detallado: "respuestas que incluyan en una o dos frases el porqué, si está en el material",
};
const FOCUS_PROMPT: Record<StudyPreferences["focus"], string> = {
  equilibrado: "",
  memorizar: "prioriza datos, definiciones y clasificaciones",
  comprender: "prioriza preguntas de por qué y cómo, y comparaciones",
  aplicar: "prioriza aplicar lo aprendido en casos o problemas",
};

/** Preferencias elegidas más lo que la app aprendió de cómo falla (null si no hay datos o lo apagó). */
export type PromptPreferences = StudyPreferences & { hint?: LearnerHint | null };

/** Líneas para el prompt, o "" si todo está por defecto. */
export function preferencePrompt(p: PromptPreferences | null | undefined): string {
  if (!p) return "";
  const parts = [DIFFICULTY_PROMPT[p.difficulty], STYLE_PROMPT[p.answer_style], FOCUS_PROMPT[p.focus]].filter(Boolean);
  return (parts.length ? `Preferencias del estudiante: ${parts.join("; ")}. Las reglas de cita mandan sobre ellas.\n` : "") + hintPrompt(p.hint);
}
