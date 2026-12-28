/**
 * Qué hace buena a una flashcard en cada tipo de materia. Tabla fija (auditable), igual que la de
 * metodologías: la IA reconoce la materia y esta tabla decide cómo deben ser las tarjetas.
 */
import type { Domain } from "./methodology";

export type CardGuide = {
  /** Formatos permitidos y cuándo usar cada uno. */
  formats: Record<string, string>;
  rules: string[];
  good: { front: string; back: string };
};

export const CARD_GUIDES: Record<Domain, CardGuide> = {
  medicina_salud: {
    formats: {
      mecanismo: "por qué ocurre o cómo actúa",
      asociacion_clinica: "hallazgo, signo o fármaco → a qué apunta",
      diferencial: "qué distingue a dos cuadros o fármacos parecidos",
      dato_clave: "dosis, valor de corte, primera línea, contraindicación",
      mini_caso: "una frase de caso clínico y una sola decisión",
    },
    rules: [
      "Pregunta como en un examen clínico: mecanismo, primera elección, contraindicación, signo distintivo.",
      "Al menos un tercio deben ser asociacion_clinica, diferencial o mini_caso, si el material lo permite.",
      "Una enumeración larga (causas, criterios) se divide en varias tarjetas; nunca «menciona las 8 causas».",
    ],
    good: { front: "¿Por qué los IECA pueden causar tos seca?", back: "Porque impiden degradar la bradicinina y esta se acumula." },
  },
  matematica: {
    formats: {
      definicion: "definición precisa con su notación",
      teorema_condiciones: "qué hipótesis exige un teorema o cuándo deja de valer",
      formula: "fórmula y qué significa cada símbolo",
      eleccion_metodo: "dado un tipo de problema, qué método conviene y por qué",
      error_comun: "qué paso está mal o qué caso se olvida",
    },
    rules: [
      "Las tarjetas son para reconocer cuándo usar cada herramienta; los cálculos largos van en ejercicios, no aquí.",
      "Escribe toda la matemática en LaTeX entre $...$ y, dentro del JSON, con la barra invertida duplicada (\\\\frac).",
      "En teoremas pregunta por las hipótesis y por lo que falla si falta una, no solo por el enunciado.",
    ],
    good: { front: "¿Qué dos hipótesis exige el teorema del valor medio para $f$ en $[a,b]$?", back: "Que $f$ sea continua en $[a,b]$ y derivable en $(a,b)$." },
  },
  ciencias_exactas: {
    formats: {
      concepto: "qué es o qué mide una magnitud",
      formula: "ley o fórmula, significado de los símbolos y unidades",
      relacion: "qué le pasa a una magnitud cuando cambia otra",
      condiciones: "cuándo vale una ley o aproximación",
      eleccion_metodo: "qué ley o balance aplicar en una situación",
    },
    rules: [
      "Mezcla fórmulas con comprensión: qué pasa si se duplica una variable, cuándo deja de valer la ley.",
      "Incluye siempre las unidades en la respuesta cuando la magnitud las tenga.",
      "Escribe fórmulas y reacciones en LaTeX entre $...$ y, dentro del JSON, con la barra invertida duplicada (\\\\frac).",
    ],
    good: { front: "Si se duplica la distancia entre dos cargas, ¿qué pasa con la fuerza eléctrica?", back: "Se reduce a la cuarta parte, porque $F \\propto 1/r^2$." },
  },
  programacion: {
    formats: {
      predecir_salida: "fragmento de hasta 5 líneas: qué imprime",
      concepto: "qué hace o para qué sirve una construcción",
      sintaxis: "cómo se escribe algo concreto",
      error_comun: "qué falla en un fragmento y por qué",
      comparacion: "cuándo usar una estructura o técnica en vez de otra",
    },
    rules: [
      "Prefiere fragmentos cortos de código a preguntas teóricas; conserva los saltos de línea del código.",
      "Pregunta por el comportamiento (complejidad, efectos, casos borde), no por definiciones de diccionario.",
      "Usa solo el lenguaje de programación que aparece en el material.",
    ],
    good: { front: "¿Por qué usar un conjunto en vez de una lista para comprobar pertenencia muchas veces?", back: "Porque buscar en un conjunto cuesta $O(1)$ en promedio y en una lista $O(n)$." },
  },
  idiomas: {
    formats: {
      completar_hueco: "frase en el idioma que se estudia con un hueco _____",
      vocabulario: "palabra o expresión en contexto → significado",
      produccion: "significado en español → cómo se dice",
      gramatica: "qué forma va y por qué",
    },
    rules: [
      "Usa frases completas en el idioma que se estudia, no palabras sueltas; el hueco se escribe _____.",
      "En completar_hueco da una pista entre paréntesis si caben varias respuestas (el verbo en infinitivo, la traducción).",
      "La explicación gramatical va en el idioma del estudiante y en una sola frase.",
    ],
    good: { front: "She _____ (vivir) here since 2010.", back: "has lived: con «since» se usa present perfect." },
  },
  derecho_humanidades: {
    formats: {
      concepto: "definición con el elemento que la distingue",
      por_que: "causa, finalidad o consecuencia",
      comparacion: "diferencia entre dos figuras, autores o períodos",
      requisitos: "un requisito o elemento concreto de una figura",
      autor_idea: "quién sostuvo una idea y frente a quién",
    },
    rules: [
      "Prefiere por_que y comparacion a fechas y nombres sueltos; una fecha solo si ordena los hechos.",
      "Si el material cita un artículo, ley o autor, nómbralo en la tarjeta con exactitud.",
      "Los requisitos se preguntan de uno en uno o por el que suele olvidarse, no como lista completa.",
    ],
    good: { front: "¿En qué se diferencia la posesión de la propiedad?", back: "La posesión es el ejercicio de hecho sobre el bien; la propiedad es el derecho sobre él." },
  },
  economia_negocios: {
    formats: {
      concepto: "qué es y qué lo distingue de algo parecido",
      formula: "indicador o fórmula, y cómo se interpreta el resultado",
      causa_efecto: "qué pasa con una variable cuando cambia otra",
      registro: "cómo se registra o clasifica una operación",
      decision: "qué conviene hacer con un dato o situación",
    },
    rules: [
      "Une cada fórmula con su interpretación: qué significa que el resultado suba, baje o sea negativo.",
      "En contabilidad pregunta dónde se clasifica o cómo se registra una operación concreta.",
      "Escribe fórmulas en LaTeX entre $...$ y los montos con la moneda del material, sin signo $ suelto.",
    ],
    good: { front: "¿Qué indica una liquidez corriente menor que 1?", back: "Que el activo corriente no alcanza para cubrir las deudas de corto plazo." },
  },
  general: {
    formats: {
      concepto: "qué es y qué lo distingue",
      por_que: "causa o razón",
      comparacion: "diferencia entre dos ideas",
      dato_clave: "un dato que conviene recordar",
      aplicacion: "qué harías con esa idea en una situación",
    },
    rules: [
      "Combina datos con comprensión: al menos un tercio de preguntas de por qué, cómo o comparación.",
      "Prioriza las ideas que el material repite, destaca o define.",
    ],
    good: { front: "¿Por qué repasar espaciado funciona mejor que releer?", back: "Porque obliga a recuperar la información cuando empieza a olvidarse." },
  },
};
