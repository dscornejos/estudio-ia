/**
 * Tabla determinista dominio -> metodología de estudio (portada del prototipo
 * APP_Builder_MAC/examples/estudio-nucleo-ia). La IA solo clasifica el dominio;
 * la metodología sale de esta tabla: auditable y testeable.
 */
export const DOMAINS = [
  "medicina_salud",
  "matematica",
  "ciencias_exactas", // física, química, ingeniería
  "programacion",
  "idiomas",
  "derecho_humanidades", // derecho, historia, filosofía, ciencias sociales
  "economia_negocios", // economía, contabilidad, finanzas, administración, marketing
  "general",
] as const;

export type Domain = (typeof DOMAINS)[number];

export type Methodology = {
  id: string;
  name: string;
  techniques: string[];
  why: string;
  /** Fracción aproximada de flashcards frente a ejercicios en un paquete mixto. */
  flashcardShare: number;
  /** Formatos de ejercicio preferidos, en orden. */
  exerciseFormats: string[];
};

export const METHODOLOGIES: Record<Domain, Methodology> = {
  medicina_salud: {
    id: "recuerdo-activo-casos",
    name: "Recuerdo activo + repetición espaciada + casos clínicos",
    techniques: ["práctica de recuperación", "repetición espaciada", "viñetas clínicas tipo examen"],
    why: "Mucho contenido factual que se olvida rápido; los exámenes suelen ser casos con opción múltiple.",
    flashcardShare: 0.6,
    exerciseFormats: ["caso_clinico", "opcion_multiple"],
  },
  matematica: {
    id: "ejemplos-resueltos-intercalado",
    name: "Ejemplos resueltos + práctica intercalada",
    techniques: [
      "ejemplos resueltos con andamiaje que se retira",
      "práctica intercalada de tipos de problema",
      "pocas tarjetas: definiciones y teoremas",
    ],
    why: "Se aprende resolviendo; mezclar tipos de problema entrena a elegir el método correcto.",
    flashcardShare: 0.25,
    exerciseFormats: ["problema", "demostracion_corta"],
  },
  ciencias_exactas: {
    id: "ejemplos-resueltos-conceptos",
    name: "Ejemplos resueltos + tarjetas de conceptos y fórmulas",
    techniques: ["ejemplos resueltos", "práctica intercalada", "recuperación de fórmulas y unidades"],
    why: "Combina comprensión conceptual con aplicación numérica.",
    flashcardShare: 0.35,
    exerciseFormats: ["problema", "opcion_multiple"],
  },
  programacion: {
    id: "practica-deliberada-codigo",
    name: "Práctica deliberada con código",
    techniques: ["predecir la salida", "completar o corregir código", "tarjetas de sintaxis y conceptos"],
    why: "La habilidad se construye escribiendo y leyendo código, no releyendo.",
    flashcardShare: 0.3,
    exerciseFormats: ["predecir_salida", "problema"],
  },
  idiomas: {
    id: "repeticion-espaciada-cloze",
    name: "Repetición espaciada con huecos (cloze)",
    techniques: ["vocabulario en contexto", "frases con huecos", "repetición espaciada"],
    why: "Vocabulario y estructuras se consolidan con recuperación frecuente y espaciada.",
    flashcardShare: 0.7,
    exerciseFormats: ["completar_hueco", "traduccion"],
  },
  derecho_humanidades: {
    id: "elaboracion-feynman",
    name: "Interrogación elaborativa + técnica Feynman + análisis de casos",
    techniques: ["preguntas de por qué/cómo", "explicar con palabras propias", "análisis de casos o fuentes"],
    why: "Importa conectar ideas y argumentar, no solo memorizar.",
    flashcardShare: 0.4,
    exerciseFormats: ["respuesta_abierta", "analisis_caso"],
  },
  economia_negocios: {
    id: "casos-e-interpretacion",
    name: "Problemas con interpretación + análisis de casos",
    techniques: ["resolver con datos y explicar el resultado", "relaciones de causa y efecto", "casos de empresa o de mercado"],
    why: "No basta con calcular: los exámenes piden interpretar el resultado y justificar una decisión.",
    flashcardShare: 0.4,
    exerciseFormats: ["problema", "analisis_caso"],
  },
  general: {
    id: "recuerdo-activo-general",
    name: "Recuerdo activo + repetición espaciada",
    techniques: ["práctica de recuperación", "repetición espaciada"],
    why: "Las dos técnicas con mayor evidencia general cuando no se distingue la materia.",
    flashcardShare: 0.5,
    exerciseFormats: ["opcion_multiple", "respuesta_abierta"],
  },
};

/** Por debajo de esta confianza se usa la metodología general (fallback seguro). */
export const MIN_CONFIDENCE = 0.6;

export function chooseMethodology(domain: string, confidence: number): { domain: Domain; methodology: Methodology } {
  const known = (DOMAINS as readonly string[]).includes(domain);
  if (!known || !(confidence >= MIN_CONFIDENCE)) return { domain: "general", methodology: METHODOLOGIES.general };
  return { domain: domain as Domain, methodology: METHODOLOGIES[domain as Domain] };
}
