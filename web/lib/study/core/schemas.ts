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
    }),
  ),
});

export const blueprintJsonSchema = {
  type: "object",
  properties: {
    question_count: { type: "integer" },
    question_types: { type: "array", items: { type: "string", enum: [...QUESTION_TYPES] } },
    time_limit_min: { type: "integer" },
    topics: { type: "array", items: { type: "string" } },
    style_notes: { type: "string", description: "Cómo se redactan las preguntas, en una o dos frases" },
  },
  required: ["question_count", "question_types", "time_limit_min", "topics", "style_notes"],
  additionalProperties: false,
} as const;

export const blueprintSchema = z.object({
  question_count: z.number().int(),
  question_types: z.array(z.enum(QUESTION_TYPES)).min(1),
  time_limit_min: z.number().int(),
  topics: z.array(z.string().max(200)).max(50),
  style_notes: z.string().max(1000),
});
