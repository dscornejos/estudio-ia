/**
 * Control de calidad de flashcards sin modelo: arregla lo que tiene arreglo (referencias al material,
 * LaTeX dañado, huecos con otro formato) y descarta la tarjeta que no sirve para recordar.
 */
import { normalize } from "./verify";

const MAX_FRONT = 400;
const MAX_BACK = 600;

/** "\frac" sin escapar dentro de JSON llega como salto de página + "rac"; se deshace. */
export function repairLatex(s: string): string {
  return s
    .replace(/\f/g, "\\f")
    .replace(/[\b]/g, "\\b")
    .replace(/\v/g, "\\v")
    .replace(/\t(?=(?:ext|imes|heta|au|an|o|frac|herefore|ilde|riangle)\b)/g, "\\t")
    .replace(/\r(?=(?:ho|ight|angle|m|ightarrow)\b)/g, "\\r");
}

const THING = "(?:texto|material|p[aá]gina|documento|diapositiva|lectura|apuntes?|autor|libro)";
const PREFIX = new RegExp(`^(¿?)\\s*(?:seg[uú]n|de acuerdo con|de acuerdo al?)\\s+(?:el|la|los|este|esta|estos)?\\s*${THING}\\s*[,:]?\\s*(¿?)`, "i");
/** Sigue apuntando al material: "en la página", "este texto" al final de frase o antes de una coma. */
const POINTS = new RegExp(`\\b(?:(?:en|seg[uú]n|de) (?:el|la|los)|(?:en |seg[uú]n |de )?(?:este|esta|estos)) ${THING}\\s*(?=[,?.:;]|$)`, "i");
const YES_NO = new Set(["si", "sí", "no", "verdadero", "falso", "verdadera", "falsa", "true", "false", "yes", "cierto", "correcto", "incorrecto"]);
const CHOICE = /\s(?:o|u|or|vs\.?|ou)\s|\//i;

const capitalize = (s: string) => s.replace(/^(¿?\s*)(\p{L})/u, (_, a: string, b: string) => a + b.toLocaleUpperCase("es"));

/** Tarjeta lista para guardar, o null si no vale la pena. */
export function polishCard<T extends { front: string; back: string }>(card: T): T | null {
  let front = repairLatex(card.front).trim();
  const back = repairLatex(card.back).trim();
  const stripped = front.replace(PREFIX, (_, a: string, b: string) => a || b);
  if (stripped !== front) front = capitalize(stripped);
  front = front.replace(/\{\{c\d+::[^}]*\}\}/g, "_____").replace(/(^|[\s("«¿])_{2,}(?=$|[\s.,;:?!)"»])/g, "$1_____");

  if (!front || !back || front.length > MAX_FRONT || back.length > MAX_BACK) return null;
  if (POINTS.test(front)) return null;
  const answer = normalize(back);
  if (YES_NO.has(answer)) return null;
  // La respuesta ya está en la pregunta (y no es una elección entre opciones).
  if (answer.length >= 4 && !CHOICE.test(front) && ` ${normalize(front)} `.includes(` ${answer} `)) return null;
  return { ...card, front, back };
}
