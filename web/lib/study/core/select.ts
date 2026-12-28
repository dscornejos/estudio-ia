/**
 * Qué preguntar y con qué páginas, sin modelo ni red. Un libro entero no cabe en las pocas llamadas
 * que da la cuota: se eligen páginas por tema y se rotan entre generaciones para cubrirlo poco a poco.
 */
import { significantWords } from "./dedupe";
import { chunkPages, isEmptyPage } from "./pages";
import type { SourcePage } from "./types";

export type TopicWeight = { name: string; weight: number };
export type TopicQuota = { name: string; count: number };

/** Reparte n unidades según los pesos (restos mayores): la suma siempre es n. */
export function apportion(n: number, weights: number[]): number[] {
  const w = weights.map((x) => (Number.isFinite(x) && x > 0 ? x : 0));
  const total = w.reduce((a, b) => a + b, 0);
  if (total === 0) return w.map(() => 0);
  const exact = w.map((x) => (n * x) / total);
  const out = exact.map(Math.floor);
  let left = n - out.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => ({ i, rest: x - Math.floor(x) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return out;
}

/** Reparte las cuotas por tema entre llamadas de tamaño dado, sin separar un tema si no hace falta. */
export function splitTopics(quotas: TopicQuota[], sizes: number[]): TopicQuota[][] {
  const pending = quotas.filter((q) => q.count > 0).map((q) => ({ ...q }));
  return sizes.map((size) => {
    const mine: TopicQuota[] = [];
    let room = size;
    while (room > 0 && pending.length) {
      const q = pending[0];
      const take = Math.min(room, q.count);
      mine.push({ name: q.name, count: take });
      q.count -= take;
      room -= take;
      if (q.count === 0) pending.shift();
    }
    return mine;
  });
}

const size = (pages: SourcePage[]) => pages.reduce((n, p) => n + p.text.length, 0);

/** Material del que se pregunta: apuntes y libros; si no hay, exámenes pasados; y si no, el sílabo. */
export function questionPool(pages: SourcePage[]): SourcePage[] {
  const withText = pages.filter((p) => !isEmptyPage(p));
  const study = withText.filter((p) => p.kind === "notes" || p.kind === "book");
  if (study.length) return study;
  const exams = withText.filter((p) => p.kind === "past_exam");
  return exams.length ? exams : withText;
}

/** 0-1: cuánto habla la página del tema (palabras del tema presentes, con más peso si se repiten). */
function relevance(topic: Set<string>, counts: Map<string, number>): number {
  if (topic.size === 0) return 0;
  let s = 0;
  for (const w of topic) s += Math.min(4, counts.get(w) ?? 0) / 4;
  return s / topic.size;
}

function wordCounts(text: string): Map<string, number> {
  const out = new Map<string, number>();
  // significantWords quita repetidas: se cuenta por línea, que basta para distinguir "lo menciona" de "trata de esto".
  for (const line of text.split(/[\n.]+/)) for (const w of significantWords(line)) out.set(w, (out.get(w) ?? 0) + 1);
  return out;
}

/** Por debajo de esto la página solo menciona el tema de pasada. */
const MIN_RELEVANCE = 0.25;

/**
 * Páginas para cada llamada. Primero las que tratan los temas de esa llamada; el espacio que sobra se
 * llena con un tramo distinto del material por llamada. `seed` (generaciones anteriores) rota ambos.
 */
export function selectPages(pool: SourcePage[], topicsPerCall: TopicQuota[][], maxChars: number, seed = 0): SourcePage[][] {
  const calls = topicsPerCall.length;
  if (size(pool) <= maxChars && calls === 1) return [pool];
  const blocks = chunkPages(pool, Math.min(maxChars, Math.max(1, Math.ceil(size(pool) / calls))));
  const step = Math.max(1, Math.floor(blocks.length / calls));
  const counts = topicsPerCall.some((t) => t.length) ? new Map(pool.map((p) => [p, wordCounts(p.text)])) : null;
  const order = new Map(pool.map((p, i) => [p, i]));

  return topicsPerCall.map((topics, call) => {
    const chosen = new Set<SourcePage>();
    let used = 0;
    const add = (p: SourcePage, limit: number) => {
      if (chosen.has(p) || (chosen.size > 0 && used + p.text.length > limit)) return;
      chosen.add(p);
      used += p.text.length;
    };
    if (counts) {
      topics.forEach((t, i) => {
        const words = significantWords(t.name);
        const ranked = pool
          .map((p) => ({ p, score: relevance(words, counts.get(p)!) }))
          .filter((x) => x.score >= MIN_RELEVANCE)
          .sort((a, b) => b.score - a.score || order.get(a.p)! - order.get(b.p)!)
          .map((x) => x.p);
        // Cada tema tiene su parte del espacio; se empieza en otro punto del ranking en cada generación.
        const limit = (maxChars * (i + 1)) / topics.length;
        const start = ranked.length ? (seed * 3) % ranked.length : 0;
        for (const p of [...ranked.slice(start), ...ranked.slice(0, start)]) add(p, limit);
      });
    }
    // Con temas, el relleno solo entra si faltó material de esos temas.
    if (!counts || topics.length === 0 || used < maxChars / 4) {
      for (const p of blocks[(call * step + seed) % blocks.length]) add(p, maxChars);
    }
    return [...chosen].sort((a, b) => order.get(a)! - order.get(b)!);
  });
}
