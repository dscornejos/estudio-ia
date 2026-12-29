/**
 * Qué preguntas entran en cada técnica y en qué orden. Reglas puras, sin IA ni red; `random` se
 * inyecta para poder probarlas.
 */
import { significantWords } from "./core/dedupe";
import { apportion } from "./core/select";
import { isCard, plain, shuffle, splitCase, type TechniqueItem, type TechniqueTopic } from "./technique-material";

type Random = () => number;
/** Fuerza que se supone a un tema sin datos: ni flojo ni dominado. */
const UNKNOWN_STRENGTH = 0.5;

const strengths = (topics: TechniqueTopic[]) => new Map(topics.map((t) => [t.id, t.strength ?? UNKNOWN_STRENGTH]));
/** Los errores pendientes, luego lo que nunca respondió y al final lo ya respondido. */
const urgency = (i: TechniqueItem) => (i.error_due ? 0 : i.answered ? 2 : 1);
const urgentFirst = (items: TechniqueItem[], random: Random) => shuffle(items, random).sort((a, b) => urgency(a) - urgency(b));

// ---------------------------------------------------------------------------
// Caso por etapas
// ---------------------------------------------------------------------------

/** Casos en el orden en que conviene hacerlos: primero los errores pendientes y luego los que nunca respondió. */
export function orderCases(items: TechniqueItem[], random: Random = Math.random): TechniqueItem[] {
  return urgentFirst(items.filter((i) => splitCase(i)), random);
}

const GENERIC = new Set("agudo aguda cronico cronica severo severa grave leve primario primaria secundario secundaria insuficiencia sindrome enfermedad infeccion trastorno lesion tumor cancer crisi dolor falla fallo shock derecho derecha izquierdo izquierda renal cardiaco cardiaca hepatico hepatica pulmonar respiratorio respiratoria cerebral".split(" "));

/**
 * true solo si la hipótesis y la respuesta coinciden con claridad: todas las palabras de la más corta
 * están en la otra. Ante la duda, false: decir "acertaste" sin serlo confunde más que callar.
 */
export function matchesAnswer(hypothesis: string, answer: string): boolean {
  const a = [...significantWords(hypothesis)];
  const b = [...significantWords(answer)];
  const [short, long] = a.length <= b.length ? [a, new Set(b)] : [b, new Set(a)];
  // Una sola palabra genérica ("aguda", "insuficiencia") no nombra nada.
  if (short.length === 1 && GENERIC.has(plain(short[0]))) return false;
  // Una negación cambia el sentido aunque las palabras coincidan.
  const negated = (s: string) => /\b(no|sin|descartar|descarta)\b/i.test(s);
  return short.some((w) => w.length >= 4) && short.every((w) => long.has(w)) && negated(hypothesis) === negated(answer);
}

// ---------------------------------------------------------------------------
// Ejemplos que se borran
// ---------------------------------------------------------------------------

export const MAX_EXAMPLES = 5;
const MIN_ROUNDS = 3;

/** Problemas parecidos (mismo tema y, si alcanza, mismo formato), del más fácil al más difícil. */
export function planExamples(items: TechniqueItem[], topics: TechniqueTopic[], used: ReadonlySet<string> = new Set(), random: Random = Math.random): TechniqueItem[] {
  const all = items.filter((i) => !isCard(i) && i.solution_steps.length >= 2);
  const fresh = all.filter((i) => !used.has(i.id));
  const strength = strengths(topics);
  const groups = new Map<string, { items: TechniqueItem[]; strength: number; exact: boolean }>();
  for (const it of fresh.length ? fresh : all) {
    for (const exact of [true, false]) {
      const key = `${it.topic_id ?? ""}|${exact ? it.format : "*"}`;
      const g = groups.get(key) ?? { items: [], strength: strength.get(it.topic_id ?? "") ?? UNKNOWN_STRENGTH, exact };
      g.items.push(it);
      groups.set(key, g);
    }
  }
  const enough = (g: { items: unknown[] }) => Number(g.items.length >= MIN_ROUNDS);
  const [best] = [...groups.values()].sort(
    (a, b) => enough(b) - enough(a) || a.strength - b.strength || (enough(a) ? Number(b.exact) - Number(a.exact) : 0) || b.items.length - a.items.length,
  );
  if (!best) return [];
  return urgentFirst(best.items, random).slice(0, MAX_EXAMPLES).sort((a, b) => (a.difficulty ?? 2) - (b.difficulty ?? 2));
}

/** Vueltas de la sesión: una por problema; con uno o dos, se repiten perdiendo pasos. */
export function exampleRounds(examples: TechniqueItem[]): number {
  if (examples.length === 0) return 0;
  if (examples.length >= MIN_ROUNDS) return examples.length;
  const steps = Math.max(...examples.map((e) => e.solution_steps.length));
  return Math.min(MAX_EXAMPLES, Math.max(MIN_ROUNDS, steps + 1));
}

/** Pasos borrados (siempre los últimos) en el nivel dado: 0 en el primero, todos en el último. */
export function hiddenSteps(total: number, level: number, rounds: number): number {
  if (level <= 0) return 0;
  return level >= rounds - 1 ? total : Math.min(total, Math.ceil((total * level) / (rounds - 1)));
}

/** Si falló dos pasos seguidos, el siguiente problema no borra más. marks: de más antiguo a más nuevo. */
export function nextLevel(level: number, marks: boolean[]): number {
  return marks.some((ok, i) => !ok && marks[i + 1] === false) ? level : level + 1;
}

/** Nota de un problema según sus pasos borrados. */
export function stepsScore(marks: boolean[]): 0 | 0.5 | 1 {
  if (marks.every(Boolean)) return 1;
  return marks.some(Boolean) ? 0.5 : 0;
}

// ---------------------------------------------------------------------------
// Sesión mixta
// ---------------------------------------------------------------------------

export const MIXED_SIZE = 10;

/**
 * Preguntas de varios temas, más de los flojos y sin dos seguidas del mismo tema mientras se pueda.
 * Vacío si no hay al menos dos temas con preguntas.
 */
export function planMixed(items: TechniqueItem[], topics: TechniqueTopic[], size = MIXED_SIZE, random: Random = Math.random): TechniqueItem[] {
  const byTopic = new Map<string, TechniqueItem[]>();
  for (const it of urgentFirst(items.filter((i) => !isCard(i) && i.topic_id), random)) {
    byTopic.set(it.topic_id!, [...(byTopic.get(it.topic_id!) ?? []), it]);
  }
  if (byTopic.size < 2) return [];
  const strength = strengths(topics);
  const queues = shuffle([...byTopic], random).map(([id, list]) => ({ id, list, weight: 1.5 - (strength.get(id) ?? UNKNOWN_STRENGTH), take: 0 }));
  // Se reparte por peso; lo que un tema no puede dar pasa a los demás.
  for (let left = Math.min(size, queues.reduce((n, q) => n + q.list.length, 0)); left > 0; ) {
    const open = queues.filter((q) => q.take < q.list.length);
    apportion(left, open.map((q) => q.weight)).forEach((n, i) => {
      const add = Math.min(n, open[i].list.length - open[i].take);
      open[i].take += add;
      left -= add;
    });
  }
  const out: TechniqueItem[] = [];
  let last = "";
  for (;;) {
    const rest = queues.filter((q) => q.take > 0).sort((a, b) => b.take - a.take);
    if (rest.length === 0) return out;
    const q = rest.find((x) => x.id !== last) ?? rest[0];
    out.push(q.list.shift()!);
    q.take--;
    last = q.id;
  }
}

/** Temas para adivinar: el correcto y hasta tres más de la sesión, en orden alfabético para no dar pistas. */
export function topicChoices(item: TechniqueItem, session: TechniqueItem[], random: Random = Math.random): string[] {
  if (!item.topic) return [];
  const others = [...new Set(session.map((i) => i.topic).filter((t): t is string => !!t && t !== item.topic))];
  return [item.topic, ...shuffle(others, random).slice(0, 3)].sort((a, b) => a.localeCompare(b, "es"));
}

// ---------------------------------------------------------------------------
// Repaso exprés
// ---------------------------------------------------------------------------

const CARD_SECONDS = 25;
const MCQ_SECONDS = 75;
const LONG_SECONDS = 180;
/** Los problemas largos solo caben si hay al menos estos minutos. */
const LONG_FROM_MIN = 10;

const seconds = (it: TechniqueItem) => (isCard(it) ? CARD_SECONDS : it.type === "mcq" ? MCQ_SECONDS : LONG_SECONDS);
const isNew = (it: TechniqueItem) => isCard(it) && (it.schedule?.last_grade ?? null) === null;

/** Cuánto urge una tarjeta ya vista: última nota mala, difícil de recordar o de intervalo corto. */
export function cardWeakness(it: TechniqueItem): number {
  const s = it.schedule;
  if (!s) return 0;
  const grade = s.last_grade === 1 ? 3 : s.last_grade === 2 ? 1.5 : 0;
  return grade + (2.5 - s.ease) * 2 + 3 / (1 + s.interval_days) + (s.due ? 1 : 0);
}

/** Lo que cabe en los minutos dados: errores pendientes (hasta 40 % del tiempo), tarjetas flojas y, como mucho, un tercio de nuevas. */
export function planExpress(items: TechniqueItem[], minutes: number, random: Random = Math.random): TechniqueItem[] {
  const budget = minutes * 60;
  const errors: TechniqueItem[] = [];
  let used = 0;
  for (const it of shuffle(items.filter((i) => !isCard(i) && i.error_due && (i.type === "mcq" || minutes >= LONG_FROM_MIN)), random)) {
    if (used + seconds(it) > budget * 0.4) continue;
    errors.push(it);
    used += seconds(it);
  }
  const room = Math.floor((budget - used) / CARD_SECONDS);
  const cards = shuffle(items.filter(isCard), random);
  const seen = cards.filter((c) => !isNew(c)).sort((a, b) => cardWeakness(b) - cardWeakness(a));
  const fresh = cards.filter(isNew);
  // Sin nada repasado todavía no hay "flojas": se empieza por las nuevas.
  const known = Math.min(seen.length, room) + errors.length;
  const maxNew = known === 0 ? room : Math.floor(known / 2);
  const news = fresh.slice(0, Math.min(maxNew, Math.max(Math.floor((room + errors.length) / 3), room - seen.length)));
  const picked = [...seen.slice(0, room - news.length), ...news];
  // Un error cada pocas tarjetas, para alternar; las nuevas quedan al final.
  const every = Math.max(1, Math.floor(picked.length / (errors.length + 1)));
  const out: TechniqueItem[] = [];
  picked.forEach((c, i) => {
    out.push(c);
    if ((i + 1) % every === 0 && errors.length) out.push(errors.shift()!);
  });
  return [...out, ...errors];
}
