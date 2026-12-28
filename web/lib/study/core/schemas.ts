/**
 * Esquemas de salida del modelo. El JSON Schema va al proveedor (structured outputs) y la
 * salida se valida otra vez con zod antes de usarla (REQ-036): si no cumple, se descarta.
 */
import { z } from "zod";
import { DOMAINS } from "./methodology";

const LEVELS = ["escolar", "universitario", "posgrado", "profesional"] as const;
const ITEM_TYPES = ["flashcard", "exercise", "mcq", "open"] as const;
const ORIGINS = ["extraido", "inspirado"] as const;
const QUESTION_TYPES = ["mcq", "open", "exercise"] as const;

export const classifyJsonSchema = {
  type: "object",
  properties: {
    subject: { type: "string", description: "Materia concreta, p. ej. 'Farmacología cardiovascular'" },
    domain: { type: "string", enum: [...DOMAINS] },
    level: { type: "string", enum: [...LEVELS] },
    language: { type: "string", description: "Código ISO 639-1 del idioma del material, p. ej. 'es'" },
    confidence: { type: "number", description: "Entre 0 y 1" },
    rationale: { type: "string", description: "Una o dos frases dirigidas al estudiante, en su idioma, sobre qué se ve en el material y cómo se examina" },
    topics: { type: "array", items: { type: "string" }, description: "De 3 a 10 temas principales del material, en el orden en que conviene estudiarlos, de 1 a 5 palabras" },
    focus: { type: "array", items: { type: "string" }, description: "De 3 a 6 tipos de cosas que se suelen preguntar en esta materia concreta, p. ej. 'mecanismo de acción'" },
  },
  required: ["subject", "domain", "level", "language", "confidence", "rationale", "topics", "focus"],
  additionalProperties: false,
} as const;

export const classifySchema = z.object({
  subject: z.string().min(1).max(200),
  domain: z.string(),
  level: z.enum(LEVELS),
  language: z.string().min(2).max(10),
  confidence: z.number(),
  rationale: z.string().max(1000),
  // Ayudas para el plan: si vienen mal, el plan sirve igual sin ellas.
  topics: z.array(z.string()).max(40).catch([]),
  focus: z.array(z.string()).max(40).catch([]),
});

export const itemsJsonSchema = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: [...ITEM_TYPES] },
          format: { type: "string" },
          origin: { type: "string", enum: [...ORIGINS] },
          front: { type: "string", description: "Pregunta, enunciado o anverso" },
          back: { type: "string", description: "Respuesta; en mcq, el texto exacto de la opción correcta" },
          options: { type: "array", items: { type: "string" } },
          solution_steps: { type: "array", items: { type: "string" } },
          topic: { type: "string", description: "Tema del ítem dentro de la materia, de 1 a 5 palabras" },
          doc: { type: "string", description: "Atributo doc de la <pagina> citada" },
          page: { type: "integer", description: "Atributo n de la <pagina> citada" },
          quote: { type: "string", description: "Frase literal de esa página, 5 a 25 palabras" },
        },
        required: ["type", "format", "origin", "front", "back", "options", "solution_steps", "topic", "doc", "page", "quote"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
} as const;

const text = z.string().trim().min(1).max(4000);

export const itemsSchema = z.object({
  items: z.array(
    z.object({
      type: z.enum(ITEM_TYPES),
      format: z.string().max(60),
      origin: z.enum(ORIGINS),
      front: text,
      back: text,
      options: z.array(z.string().max(1000)).max(8),
      solution_steps: z.array(z.string().max(2000)).max(20),
      // Un tema ausente o raro no invalida el ítem: queda sin tema.
      topic: z.string().optional().catch(undefined),
      doc: z.string().max(20),
      page: z.number().int().min(1),
      quote: z.string().max(2000),
      // Solo en práctica. Si vienen mal, el ítem vale igual sin ellos.
      option_notes: z.array(z.string().max(1000)).max(8).optional().catch(undefined),
      difficulty: z.number().int().min(1).max(3).optional().catch(undefined),
    }),
  ),
});

/** Ítems de práctica: los mismos campos y, además, la dificultad y una nota por opción. */
export const practiceJsonSchema = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          ...itemsJsonSchema.properties.items.items.properties,
          type: { type: "string", enum: [...QUESTION_TYPES] },
          option_notes: {
            type: "array",
            items: { type: "string" },
            description: "Solo en mcq: una nota por opción, en el mismo orden que options. Por qué es correcta o qué confusión lleva a elegirla",
          },
          difficulty: { type: "integer", description: "1 fácil, 2 media, 3 difícil" },
        },
        required: [...itemsJsonSchema.properties.items.items.required, "option_notes", "difficulty"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
} as const;

export const blueprintJsonSchema = {
  type: "object",
  properties: {
    question_count: { type: "integer", description: "Preguntas de UN examen, no la suma de todos" },
    mcq_percent: { type: "integer", description: "Porcentaje de preguntas de opción múltiple" },
    open_percent: { type: "integer", description: "Porcentaje de preguntas de respuesta abierta o desarrollo" },
    exercise_percent: { type: "integer", description: "Porcentaje de problemas con resolución por pasos" },
    options_per_question: { type: "integer", description: "Opciones por pregunta de opción múltiple; 0 si no hay" },
    time_limit_min: { type: "integer" },
    difficulty: { type: "integer", description: "1 fácil, 2 media, 3 difícil" },
    topics: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "Tema evaluado, de 1 a 5 palabras" },
          weight: { type: "number", description: "Porcentaje del examen dedicado al tema" },
        },
        required: ["name", "weight"],
        additionalProperties: false,
      },
    },
    style_notes: { type: "string", description: "Cómo se redactan las preguntas, en una o dos frases" },
  },
  required: ["question_count", "mcq_percent", "open_percent", "exercise_percent", "options_per_question", "time_limit_min", "difficulty", "topics", "style_notes"],
  additionalProperties: false,
} as const;

const percent = z.number().min(0).max(100);

/** Formato inferido de los exámenes pasados. También valida el que se guardó en un simulacro anterior. */
export const examFormatSchema = z
  .object({
    question_count: z.number().int().min(1),
    mcq_percent: percent,
    open_percent: percent,
    exercise_percent: percent,
    options_per_question: z.number().int().min(0).max(10),
    time_limit_min: z.number().int().min(1),
    difficulty: z.number().int().min(1).max(3),
    topics: z.array(z.object({ name: z.string().max(200), weight: z.number().min(0) })).max(50),
    style_notes: z.string().max(1000),
  })
  .refine((f) => f.mcq_percent + f.open_percent + f.exercise_percent > 0);

export type ExamFormat = z.infer<typeof examFormatSchema>;
