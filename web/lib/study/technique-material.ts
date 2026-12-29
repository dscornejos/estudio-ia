/**
 * Convierte lo ya generado (tarjetas y preguntas) en material para las técnicas, sin IA y sin red.
 */
import type { ApiItem } from "@/lib/generation/client";
import type { TechniqueCounts } from "./techniques";

export type TechniqueItem = ApiItem & {
  topic_id: string | null;
  topic: string | null;
  /** Solo flashcards: estado en el calendario. */
  schedule: { due: boolean; interval_days: number; ease: number; last_grade: number | null } | null;
  /** Solo preguntas: ya la respondió alguna vez. */
  answered: boolean;
  /** Está en el cuaderno de errores y toca repetirla. */
  error_due: boolean;
};

export type TechniqueTopic = { id: string; name: string; strength: number | null };

export const isCard = (it: ApiItem) => it.type === "flashcard";

/** Un caso partido: lo que se va contando y la pregunta final. */
export type CaseStages = { stages: string[]; question: string };

const MAX_STAGES = 4;

/** Reparte frases en grupos de largo parecido, sin partir ninguna. */
function group(sentences: string[], groups: number): string[] {
  const total = sentences.reduce((n, s) => n + s.length, 0);
  const out: string[][] = [[]];
  let used = 0;
  sentences.forEach((s, i) => {
    const left = sentences.length - i;
    const open = out[out.length - 1];
    if (open.length && out.length < groups && (used + s.length / 2 >= (total * out.length) / groups || left <= groups - out.length)) out.push([s]);
    else open.push(s);
    used += s.length;
  });
  return out.map((g) => g.join(" "));
}

/** Parte un caso de opción múltiple en 2 a 4 etapas; null si no da para contarlo por partes. */
export function splitCase(it: ApiItem): CaseStages | null {
  if (it.type !== "mcq" || it.options.length < 2 || it.format !== "caso_clinico") return null;
  const text = it.front.trim();
  const cut = text.lastIndexOf("\n\n");
  let vignette = cut > 0 ? text.slice(0, cut) : "";
  let question = cut > 0 ? text.slice(cut).trim() : "";
  if (!vignette) {
    const m = /^([\s\S]+[.;:])\s+(¿[^¿]+\?|[^.?]+\?)\s*$/.exec(text);
    if (!m) return null;
    [, vignette, question] = m;
  }
  // Punto seguido de mayúscula: no corta decimales, "mm Hg" ni abreviaturas en minúscula.
  const sentences = vignette
    .replace(/\s+/g, " ")
    // Sin mirar hacia atrás en la expresión: Safari anterior a 16.4 no lo admite y no cargaría la página.
    .replace(/(\S+[.;]) (?=[\p{Lu}¿])/gu, (m, word: string) => (/(?:^|\P{L})(?:Dr|Dra|Sr|Sra|aprox|mg|ml)\.$/u.test(word) ? m : `${word}\n`))
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length < 2) return null;
  return { stages: group(sentences, Math.min(MAX_STAGES, sentences.length)), question };
}

/** Frase literal del material con un hueco. */
export type Gap = { before: string; answer: string; after: string };

const STOP = new Set("a al ante bajo con contra cual cuando de del desde donde e el ella ellos en entre era es esta este esto fue ha han hasta la las le les lo los mas más me mi muy ni no nos o para pero por porque que qué se ser si sí sin sobre son su sus también tan un una unas uno unos y ya the of and to in is are for with on by an as at".split(" "));

export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Una cifra va entera, con su signo y sus decimales ("-70", "7,35", "1.000", "10-20"): media cifra sería otra respuesta. */
const WORD = /[-−]?\p{N}+(?:[.,]\p{N}+)*[\p{L}\p{N}\-/%]*|\p{L}[\p{L}\p{N}\-/]*/gu;
/** Forma comparable: sin tildes, y 7,35 igual que 7.35. */
export const gapKey = (s: string) => plain(s).replace(/−/g, "-").replace(/(\d),(?=\d)/g, "$1.");

const MAX_GAP_WORDS = 3;
const MIN_AROUND = 4;

/**
 * Hueco para una tarjeta: el tramo más largo de la respuesta que aparece tal cual en su cita. Sin
 * coincidencia no hay hueco, porque borrar una palabra al azar no preguntaría nada importante.
 */
export function makeGap(it: ApiItem): Gap | null {
  if (!isCard(it) || !it.back || !it.source || "deleted" in it.source || !it.source.quote) return null;
  const quote = it.source.quote;
  if (/[$\\]/.test(quote)) return null;
  const words = [...quote.matchAll(WORD)].map((m) => ({ text: m[0], key: gapKey(m[0]), at: m.index }));
  const answer = new Set([...it.back.matchAll(WORD)].map((m) => gapKey(m[0])));
  const useful = (w: { key: string }) => !STOP.has(w.key) && (w.key.length > 2 || /\d/.test(w.key));
  const name = (i: number) => /^\p{Lu}/u.test(words[i]?.text ?? "") && !(i === 0 && STOP.has(words[i].key));
  /** Entre la palabra i y la siguiente hay un nombre propio que no se debe partir ("San | Martín"). */
  const insideName = (i: number) => name(i) && name(i + 1) && quote.slice(words[i].at + words[i].text.length, words[i + 1].at) === " ";
  let best: { from: number; to: number; size: number } | null = null;
  for (let from = 0; from < words.length; from++) {
    if (!useful(words[from]) || !answer.has(words[from].key) || insideName(from - 1)) continue;
    for (let to = from; to < Math.min(words.length, from + MAX_GAP_WORDS); to++) {
      if (!answer.has(words[to].key)) break;
      // Un hueco no cruza signos de puntuación.
      if (to > from && /[^\s]/.test(quote.slice(words[to - 1].at + words[to - 1].text.length, words[to].at))) break;
      if (!useful(words[to]) || insideName(to) || words.length - (to - from + 1) < MIN_AROUND) continue;
      const size = words.slice(from, to + 1).filter(useful).reduce((n, w) => n + w.key.length, 0);
      if (!best || size > best.size) best = { from, to, size };
    }
  }
  if (!best) return null;
  const start = words[best.from].at;
  const end = words[best.to].at + words[best.to].text.length;
  return { before: quote.slice(0, start), answer: quote.slice(start, end), after: quote.slice(end) };
}

export function countMaterial(items: TechniqueItem[]): TechniqueCounts {
  const visible = items.filter((i) => !i.blocked);
  return {
    cards: visible.filter(isCard).length,
    questions: visible.filter((i) => !isCard(i)).length,
    stepped: visible.filter((i) => !isCard(i) && i.solution_steps.length >= 2).length,
    cases: visible.filter((i) => splitCase(i)).length,
    gaps: visible.filter((i) => makeGap(i)).length,
    topics: new Set(visible.map((i) => i.topic_id).filter(Boolean)).size,
  };
}

/** Copia barajada. */
export function shuffle<T>(xs: T[], random: () => number = Math.random): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
