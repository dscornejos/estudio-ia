/** Recuerdo libre: compara lo que se escribió con las tarjetas del tema. Solo palabras; sin IA ni red. */
import { isNearDuplicate, significantWords } from "./core/dedupe";
import { isCard, type TechniqueItem, type TechniqueTopic } from "./technique-material";

export type Mark = 0 | 0.5 | 1;
export const MIN_IDEAS = 3;
export const MAX_IDEAS = 12;

/** Tarjetas distintas, primero las menos firmes. */
export function recallIdeas(items: TechniqueItem[], max = MAX_IDEAS): TechniqueItem[] {
  const out: TechniqueItem[] = [];
  const cards = items.filter((i) => isCard(i) && !i.blocked && i.back);
  for (const c of cards.sort((a, b) => (a.schedule?.interval_days ?? 0) - (b.schedule?.interval_days ?? 0))) {
    if (out.length >= max) break;
    if (!out.some((o) => isNearDuplicate({ front: o.front, back: o.back ?? "" }, { front: c.front, back: c.back ?? "" }))) out.push(c);
  }
  return out;
}

/** Temas con ideas suficientes: flojos, luego sin datos, luego firmes. */
export function recallTopics(topics: TechniqueTopic[], items: TechniqueItem[]): (TechniqueTopic & { ideas: number })[] {
  return topics
    .map((t) => ({ ...t, ideas: recallIdeas(items.filter((i) => i.topic_id === t.id)).length }))
    .filter((t) => t.ideas >= MIN_IDEAS)
    .sort((a, b) => (a.strength ?? 0.7) - (b.strength ?? 0.7));
}

/** Palabras del texto sin fórmulas ni código, que no se pueden comparar así. */
const wordsOf = (s: string) => significantWords(s.replace(/\$\$?[^$]*\$\$?|```[\s\S]*?```/g, " "));

/** Misma palabra o misma raíz: "inhiben" e "inhibición" sí; las cifras y palabras cortas, solo idénticas. */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const short = Math.min(a.length, b.length);
  if (short < 6 || /\d/.test(a + b)) return false;
  const root = Math.max(5, short - 2);
  return a.slice(0, root) === b.slice(0, root);
}

const FULL = 0.6;
const HALF = 0.3;

/** Cuánto de la idea aparece en lo escrito: 1 mencionada, 0.5 a medias, 0 no aparece. */
export function markIdea(written: string, idea: { front: string; back: string | null }): Mark {
  const mine = [...wordsOf(written)];
  if (mine.length === 0) return 0;
  const has = (w: string) => mine.some((m) => sameWord(m, w));
  const front = wordsOf(idea.front);
  const back = [...wordsOf(idea.back ?? "")];
  // Lo que la respuesta agrega a la pregunta; si no agrega nada, toda la respuesta.
  const added = back.filter((w) => !front.has(w));
  const key = added.length ? added : back;
  if (key.length === 0) return 0;
  const share = key.filter(has).length / key.length;
  if (share < HALF) return 0;
  if (share < FULL) return 0.5;
  // Una o dos palabras sueltas pueden venir de otra idea: hace falta algo de la pregunta.
  return key.length <= 2 && front.size > 0 && ![...front].some(has) ? 0.5 : 1;
}
