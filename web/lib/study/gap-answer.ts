/** Corrige una palabra escrita en un hueco. Perdona tildes y una errata, nunca cifras ni unidades. */
import { gapKey, plain } from "./technique-material";

export type GapVerdict = {
  ok: boolean;
  /** Vale, pero conviene mostrar cómo se escribe. */
  spelling: boolean;
};

const MIN_TYPO_LETTERS = 6;
const tidy = (s: string) => s.trim().replace(/^[\s"'«»“”.,;:¿?¡!()]+|[\s"'«»“”.,;:¿?¡!()]+$/g, "").replace(/\s+/g, " ");
/** El guion entre palabras vale como espacio; el de un número negativo se conserva. */
const tokens = (s: string) => gapKey(s).replace(/([\p{L}\p{N}])-(?=[\p{L}\p{N}])/gu, "$1 ").split(/\s+/).filter(Boolean);
const written = (s: string) => s.toLowerCase().replace(/−/g, "-").replace(/(\d),(?=\d)/g, "$1.");

/** Una letra de más, de menos, cambiada o dos vecinas intercambiadas. */
export function oneTypo(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x.length > 1 && x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

const samePlural = (a: string, b: string) => a + "s" === b || b + "s" === a;

/**
 * known: palabras del material (en su forma plain). Si lo escrito es otra palabra del curso no es una
 * errata sino una confusión: "hipercalemia" por "hipercalcemia".
 */
export function checkGap(given: string, answer: string, known: ReadonlySet<string> = new Set()): GapVerdict {
  const g = tidy(given);
  const a = tidy(answer);
  const [gt, at] = [tokens(g), tokens(a)];
  const wrong = { ok: false, spelling: false };
  if (gt.length === 0 || gt.length !== at.length) return wrong;
  let typos = 0;
  for (let i = 0; i < at.length; i++) {
    if (gt[i] === at[i]) continue;
    if (/\d/.test(gt[i] + at[i]) || at[i].length < MIN_TYPO_LETTERS || !oneTypo(gt[i], at[i])) return wrong;
    if (known.has(gt[i]) && !samePlural(gt[i], at[i])) return wrong;
    if (++typos > 1) return wrong;
  }
  return { ok: true, spelling: typos > 0 || written(g) !== written(a) };
}

export function vocabulary(texts: string[]): Set<string> {
  return new Set(texts.flatMap((t) => [...plain(t).matchAll(/[\p{L}\p{N}]+/gu)].map((m) => m[0])));
}
