/**
 * Catálogo de técnicas de estudio. Puro (sin red ni servidor): lo usan las pantallas, la API y quien
 * recomienda. `fit` es una tabla fija y auditable, como la de metodologías: 0 no conviene, 3 ideal.
 */
import type { Domain } from "./core/methodology";

export const TECHNIQUE_IDS = ["recuerdo-libre", "sesion-mixta", "ejemplos-guiados", "caso-por-etapas", "completar", "repaso-expres", "audio", "ficha", "imagenes", "mapa"] as const;
export type TechniqueId = (typeof TECHNIQUE_IDS)[number];
export type Trains = "recordar" | "comprender" | "aplicar" | "distinguir";

/** Lo que ya hay generado en el curso (o en un tema) y sirve para las técnicas. */
export type TechniqueCounts = {
  cards: number;
  /** Preguntas para practicar: opción múltiple, problemas y abiertas. */
  questions: number;
  /** Con solución de 2 pasos o más. */
  stepped: number;
  /** Casos clínicos que se pueden contar por partes. */
  cases: number;
  /** Tarjetas de las que sale una frase del material con un hueco. */
  gaps: number;
  topics: number;
};

export type Technique = {
  id: TechniqueId;
  name: string;
  /** Qué se hace, en una frase. */
  what: string;
  /** Por qué funciona, en una frase. */
  why: string;
  minutes: number;
  trains: Trains[];
  fit: Record<Domain, 0 | 1 | 2 | 3>;
  /** Mínimos para poder hacerla. */
  needs: Partial<TechniqueCounts>;
  /** Se practica con lo que crea el estudiante (láminas, mapas): siempre se puede empezar, pero no se recomienda sola. */
  own?: true;
  /** Solo la ficha gasta IA, y una sola vez por tema. */
  usesAi: boolean;
};

type Fit = Technique["fit"];
/** Orden: medicina, matemática, ciencias exactas, programación, idiomas, derecho/humanidades, economía, general. */
const fit = (...v: (0 | 1 | 2 | 3)[]): Fit => ({
  medicina_salud: v[0], matematica: v[1], ciencias_exactas: v[2], programacion: v[3],
  idiomas: v[4], derecho_humanidades: v[5], economia_negocios: v[6], general: v[7],
});

export const TECHNIQUES: Record<TechniqueId, Technique> = {
  "caso-por-etapas": {
    id: "caso-por-etapas",
    name: "Caso por etapas",
    what: "El caso se revela por partes y en cada una anotas en qué piensas, antes de ver las opciones.",
    why: "Decidir con datos incompletos y corregirte sobre la marcha es lo que se hace frente a un paciente.",
    minutes: 8,
    trains: ["aplicar", "distinguir"],
    fit: fit(3, 0, 0, 0, 0, 0, 0, 0),
    needs: { cases: 1 },
    usesAi: false,
  },
  "ejemplos-guiados": {
    id: "ejemplos-guiados",
    name: "Ejemplos que se borran",
    what: "Empiezas con un problema resuelto y en cada uno desaparece un paso más, hasta resolverlo entero.",
    why: "Al empezar un tema, estudiar soluciones enseña más que atascarse; quitar los pasos poco a poco te deja resolviendo por tu cuenta.",
    minutes: 15,
    trains: ["comprender", "aplicar"],
    fit: fit(0, 3, 3, 3, 0, 0, 2, 1),
    needs: { stepped: 1 },
    usesAi: false,
  },
  "sesion-mixta": {
    id: "sesion-mixta",
    name: "Sesión mixta",
    what: "Preguntas de temas distintos, alternadas y sin decirte de cuál es cada una.",
    why: "Mezclar temas cuesta más en el momento, pero entrena a reconocer qué método o concepto toca, como en el examen.",
    minutes: 15,
    trains: ["distinguir", "aplicar"],
    fit: fit(2, 3, 3, 2, 2, 2, 3, 2),
    needs: { questions: 4, topics: 2 },
    usesAi: false,
  },
  "recuerdo-libre": {
    id: "recuerdo-libre",
    name: "Recuerdo libre",
    what: "Escribes todo lo que recuerdas de un tema y ves qué ideas del material te faltaron.",
    why: "Sacar la información de la memoria sin pistas la fija más que releer, y deja a la vista los huecos.",
    minutes: 10,
    trains: ["recordar", "comprender"],
    fit: fit(3, 1, 2, 1, 1, 3, 2, 3),
    needs: { cards: 3 },
    usesAi: false,
  },
  completar: {
    id: "completar",
    name: "Completar frases",
    what: "Frases de tu propio material con la palabra clave borrada. Escríbela.",
    why: "Escribir la palabra exacta obliga a recordarla en su contexto, no solo a reconocerla.",
    minutes: 6,
    trains: ["recordar"],
    fit: fit(2, 0, 1, 1, 3, 2, 1, 2),
    needs: { gaps: 3 },
    usesAi: false,
  },
  ficha: {
    id: "ficha",
    name: "Ficha del tema",
    what: "Apuntes al estilo Cornell con preguntas al margen, una tabla para comparar y una línea de tiempo si el tema la tiene.",
    why: "Tapar los apuntes y responder con las preguntas del margen convierte un resumen en una prueba.",
    minutes: 12,
    trains: ["comprender", "distinguir"],
    fit: fit(3, 1, 2, 1, 1, 3, 2, 2),
    needs: { topics: 1 },
    usesAi: true,
  },
  "repaso-expres": {
    id: "repaso-expres",
    name: "Repaso exprés",
    what: "Diez minutos con lo que peor te sale: errores pendientes y tarjetas menos firmes.",
    why: "Con poco tiempo rinde más recuperar lo flojo que volver a leerlo todo.",
    minutes: 10,
    trains: ["recordar"],
    fit: fit(2, 1, 1, 1, 2, 2, 2, 2),
    needs: { cards: 3 },
    usesAi: false,
  },
  audio: {
    id: "audio",
    name: "Repaso por audio",
    what: "Escuchas la pregunta, tienes unos segundos para responder en voz alta y luego oyes la respuesta.",
    why: "Convierte un trayecto o una caminata en práctica de recuerdo, sin mirar la pantalla.",
    minutes: 10,
    trains: ["recordar"],
    fit: fit(2, 0, 0, 0, 2, 2, 1, 1),
    needs: { cards: 3 },
    usesAi: false,
  },
  imagenes: {
    id: "imagenes",
    name: "Tapar partes de una imagen",
    what: "Cubres los rótulos de una lámina, un esquema o un mapa, y dices de memoria qué hay debajo de cada uno.",
    why: "Recordar cada parte en su sitio fija también la ubicación, que es lo que se pierde al leer una lista de nombres.",
    minutes: 8,
    trains: ["recordar", "distinguir"],
    fit: fit(3, 1, 2, 1, 2, 1, 1, 2),
    needs: {},
    own: true,
    usesAi: false,
  },
  mapa: {
    id: "mapa",
    name: "Mapa conceptual",
    what: "Unes los conceptos de un tema con frases cortas y luego reconstruyes el mapa con partes borradas.",
    why: "Decir con palabras cómo se relacionan dos ideas obliga a entenderlas, y rehacer el mapa de memoria las fija.",
    minutes: 15,
    trains: ["comprender", "recordar"],
    fit: fit(2, 1, 2, 1, 1, 3, 2, 2),
    needs: {},
    own: true,
    usesAi: false,
  },
};

export function isTechnique(id: string): id is TechniqueId {
  return (TECHNIQUE_IDS as readonly string[]).includes(id);
}

export function techniqueHref(courseId: string, id: TechniqueId, topicId?: string | null): string {
  return `/estudio/${courseId}/tecnicas/${id}${topicId ? `?tema=${topicId}` : ""}`;
}

export function isAvailable(t: Technique, c: TechniqueCounts): boolean {
  return Object.entries(t.needs).every(([k, min]) => c[k as keyof TechniqueCounts] >= (min ?? 0));
}

/** Las que se pueden hacer ya con lo que hay. */
export function availableTechniques(c: TechniqueCounts): TechniqueId[] {
  return TECHNIQUE_IDS.filter((id) => isAvailable(TECHNIQUES[id], c));
}

/** Las que sirven para la materia, de más a menos adecuada; a igualdad, el orden del catálogo. */
export function techniquesFor(domain: string | null | undefined): Technique[] {
  const d = (domain && domain in TECHNIQUES.audio.fit ? domain : "general") as Domain;
  return Object.values(TECHNIQUES).filter((t) => t.fit[d] > 0).sort((a, b) => b.fit[d] - a.fit[d]);
}
