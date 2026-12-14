import type { SourcePage } from "../types";

/** Material de ejemplo realista (texto propio, sin derechos de terceros). */
export const FARMACO: SourcePage[] = [
  {
    sourceId: "up-farmaco",
    kind: "notes",
    page: 1,
    text:
      "Farmacología cardiovascular. Los betabloqueantes reducen la frecuencia cardiaca y la contractilidad " +
      "al bloquear los receptores beta1 adrenérgicos. Están contraindicados en el asma grave porque el bloqueo " +
      "beta2 puede provocar broncoespasmo.",
  },
  { sourceId: "up-farmaco", kind: "notes", page: 2, text: "   " },
  {
    sourceId: "up-farmaco",
    kind: "notes",
    page: 3,
    text:
      "Los inhibidores de la enzima convertidora de angiotensina (IECA) pueden causar tos seca persistente " +
      "por acumulación de bradicinina. El efecto adverso más grave es el angioedema.",
  },
];

export const FARMACO_EXAM: SourcePage[] = [
  {
    sourceId: "up-examen",
    kind: "past_exam",
    page: 1,
    text:
      "Examen parcial 2025. Tiempo: 60 minutos. Pregunta 1. Paciente de 58 años con hipertensión inicia " +
      "enalapril y a las dos semanas consulta por tos seca. ¿Cuál es el mecanismo más probable? " +
      "a) bloqueo beta1 b) acumulación de bradicinina c) hipopotasemia d) vasodilatación directa",
  },
];

export const CALCULO: SourcePage[] = [
  {
    sourceId: "up-calculo",
    kind: "book",
    page: 12,
    text:
      "La derivada de una función mide su razón de cambio instantánea. Regla de la cadena: la derivada de " +
      "f(g(x)) es f'(g(x)) por g'(x). Ejercicio 3: deriva sen(x al cuadrado).",
  },
];
