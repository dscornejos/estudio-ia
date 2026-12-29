/**
 * Práctica: ejercicios y simulacros. Pensado para una cuota diaria pequeña: hasta QUESTIONS_PER_CALL
 * preguntas por llamada, con las páginas elegidas por tema en vez de recorrer todo el material, y el
 * formato del examen pasado se infiere una vez y se reutiliza.
 */
import { LlmError, type LlmClient } from "@/lib/llm/types";
import { preferencePrompt } from "../preferences";
import { ASK_FACTOR, callsFor } from "./cost";
import { dedupeItems, significantWords } from "./dedupe";
import { repairLatex } from "./latex";
import type { Domain } from "./methodology";
import { chunkPages, docAliases, isEmptyPage, renderPages } from "./pages";
import {
  assertHasText,
  checkCount,
  contextBlock,
  dataField,
  FATAL,
  GUARD,
  LIMITS,
  roundRobin,
  runChunks,
  stats,
  type GenerationResult,
  type StudyPlan,
} from "./pipeline";
import { blueprintJsonSchema, examFormatSchema, practiceJsonSchema, type ExamFormat } from "./schemas";
import { apportion, questionPool, selectPages, splitTopics, type TopicQuota, type TopicWeight } from "./select";
import { cleanTopic, topicKey } from "./topics";
import type { ItemType, SourcePage, StudyItem } from "./types";
import { SourceIndex, verifyItems, type RawItem } from "./verify";

const CHARS_PER_CALL = 40_000;
const EXAM_CHARS_PER_CALL = 8_000;
const EXAM_SAMPLE_CHARS = 24_000;
/** Preguntas ya hechas que se le recuerdan al modelo para que no las repita. */
const MAX_REMEMBERED = 40;

type QuestionType = "mcq" | "open" | "exercise";
const TYPES: QuestionType[] = ["mcq", "exercise", "open"];
export type TypeShare = Record<QuestionType, number>;
export type Difficulty = "basico" | "intermedio" | "avanzado";

export type PracticeOptions = {
  /** Temas y su peso. Vacío: se cubre el material por igual. */
  topics?: TopicWeight[];
  /** Usar solo esos temas aunque el examen pasado evalúe otros. */
  onlyTopics?: boolean;
  difficulty?: Difficulty;
  existing?: { front: string; back: string }[];
  /** Generaciones anteriores del curso: rota las páginas para no preguntar siempre lo mismo. */
  seed?: number;
  concurrency?: number;
  onProgress?: (done: number, total: number) => void;
};

/** Reparto por tipo cuando no hay examen pasado que imitar. */
const DEFAULT_SHARE: Record<Domain, TypeShare> = {
  medicina_salud: { mcq: 100, exercise: 0, open: 0 },
  matematica: { mcq: 40, exercise: 60, open: 0 },
  ciencias_exactas: { mcq: 40, exercise: 60, open: 0 },
  programacion: { mcq: 50, exercise: 50, open: 0 },
  idiomas: { mcq: 60, exercise: 0, open: 40 },
  derecho_humanidades: { mcq: 50, exercise: 0, open: 50 },
  economia_negocios: { mcq: 60, exercise: 40, open: 0 },
  general: { mcq: 70, exercise: 0, open: 30 },
};

const MINUTES: Record<ItemType, number> = { flashcard: 0.5, mcq: 1.5, exercise: 5, open: 5 };

const MATH_GUIDE =
  "Enunciados completos, con todos los datos y unidades. Resuelve tú cada problema antes de escribir la respuesta y comprueba el " +
  "resultado. En exercise, back es solo el resultado, sin frases ni procedimiento, para poder compararlo con lo que escriba el estudiante: " +
  "$\\\\frac{3}{4}$, $x = 2$ y $x = -3$, 4.9 m/s; una sola pregunta por problema. En solution_steps cada paso dice qué regla se aplica y muestra la operación. Mezcla tipos de problema para que haya " +
  "que elegir el método. Los distractores de mcq son resultados de errores típicos (signo, regla mal aplicada, unidades).";

const DOMAIN_GUIDE: Record<Domain, string> = {
  medicina_salud:
    "Prefiere casos clínicos: front empieza con la viñeta (edad, sexo, motivo de consulta, antecedentes, examen físico y, si aporta, " +
    "laboratorio con unidades), luego una línea en blanco y una sola pregunta: diagnóstico más probable, siguiente paso, mecanismo o " +
    "tratamiento. Los datos del paciente pueden ser inventados; el conocimiento médico evaluado sale de las páginas. Que no se pueda " +
    "responder sin leer el caso, y que los distractores sean diagnósticos o fármacos que se confunden de verdad.",
  matematica: MATH_GUIDE,
  ciencias_exactas: MATH_GUIDE,
  programacion:
    "Usa fragmentos de código cortos entre ``` y pide predecir la salida, encontrar el error o completar una línea. Ejecuta el código " +
    "mentalmente paso a paso antes de fijar la respuesta.",
  idiomas: "Usa oraciones completas y con contexto: huecos, traducción y corrección de errores.",
  derecho_humanidades:
    "Plantea casos o fuentes breves y pide aplicar, comparar o argumentar. En las abiertas, back es una respuesta modelo y solution_steps " +
    "lista los puntos que debe tener una buena respuesta.",
  economia_negocios:
    "Plantea situaciones breves de una empresa o un mercado con sus datos y pide calcular e interpretar un indicador, registrar una " +
    "operación o decidir. En los cálculos muestra la operación en solution_steps y di qué significa el resultado.",
  general: "Pregunta por ideas importantes y su aplicación, no por detalles anecdóticos.",
};

const DIFFICULTY_GUIDE: Record<Difficulty, string> = {
  basico: "Dificultad fácil: un concepto y un solo paso por pregunta (difficulty 1, alguna 2).",
  intermedio: "Dificultad media: relaciona dos ideas o exige dos o tres pasos (difficulty 2, alguna 1 y 3).",
  avanzado: "Dificultad alta: varios pasos de razonamiento y distinguir conceptos parecidos (difficulty 3, alguna 2).",
};
const LEVELS: Difficulty[] = ["basico", "intermedio", "avanzado"];

const PRACTICE_RULES =
  "Reglas:\n" +
  "- Cada pregunta lleva 'doc' y 'page' (atributos de la etiqueta <pagina> de donde sale) y 'quote': una frase de 5 a 25 palabras " +
  "copiada literalmente de esa página que respalde la respuesta. Sin cita literal, no generes la pregunta.\n" +
  "- Si copias una pregunta de un examen pasado, origin='extraido' y resuélvela; si la creas o cambias sus datos, origin='inspirado'. " +
  "No copies más de 50 palabras seguidas del material en ningún campo.\n" +
  "- type: 'mcq' ('back' igual al texto exacto de la opción correcta, sin letras como 'A)' delante), 'exercise' (problema; 'back' es el " +
  "resultado final) u 'open' ('back' es la respuesta modelo).\n" +
  "- En mcq hay una sola respuesta correcta, opciones de longitud parecida y nada de 'todas las anteriores'. 'option_notes' explica cada " +
  "opción en una frase, en el mismo orden que 'options'. En los demás tipos, 'options' y 'option_notes' van vacíos.\n" +
  "- 'solution_steps': la solución paso a paso, de 2 a 6 pasos cortos. El primero orienta sin dar la respuesta, porque se muestra como pista.\n" +
  "- Fórmulas siempre en LaTeX entre signos de dólar: $x^2$ en línea y $$...$$ en bloque. Es JSON: escribe cada barra invertida doble (\\\\frac).\n" +
  "- 'format' es el formato pedagógico (caso_clinico, problema, predecir_salida, analisis_caso...).\n" +
  "- 'topic' es el tema en 1 a 5 palabras. Usa el nombre exacto de reparto_por_tema o de temas_existentes si encaja.\n";

function shareOf(domain: Domain, exam?: ExamFormat): TypeShare {
  return exam ? { mcq: exam.mcq_percent, exercise: exam.exercise_percent, open: exam.open_percent } : DEFAULT_SHARE[domain];
}

function countsByType(n: number, share: TypeShare): TypeShare {
  const c = apportion(n, TYPES.map((t) => share[t]));
  return Object.fromEntries(TYPES.map((t, i) => [t, c[i]])) as TypeShare;
}

/** Baraja las opciones: el modelo tiende a poner la correcta siempre en el mismo sitio. */
export function shuffleOptions(it: StudyItem, random: () => number = Math.random): StudyItem {
  if (it.type !== "mcq" || it.options.some((o) => /\b(anteriores|ninguna de|todas las|ambas)\b/i.test(o))) return it;
  const idx = it.options.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return { ...it, options: idx.map((i) => it.options[i]), ...(it.option_notes ? { option_notes: idx.map((i) => it.option_notes![i]) } : {}) };
}

/** Elige `count` preguntas acercándose al reparto por tipo y por tema; si no alcanza, completa con el resto. */
export function pickByQuota(items: StudyItem[], count: number, types: TypeShare, topics: TopicQuota[]): StudyItem[] {
  const typeLeft: Record<string, number> = { ...types };
  const topicLeft = new Map(topics.map((t) => [topicKey(t.name), t.count]));
  const picked = new Set<StudyItem>();
  const take = (it: StudyItem) => {
    picked.add(it);
    typeLeft[it.type] = (typeLeft[it.type] ?? 0) - 1;
    const k = topicKey(it.topic ?? "");
    topicLeft.set(k, (topicLeft.get(k) ?? 0) - 1);
  };
  const passes: ((it: StudyItem) => boolean)[] = [
    (it) => typeLeft[it.type] > 0 && (topics.length === 0 || (topicLeft.get(topicKey(it.topic ?? "")) ?? 0) > 0),
    (it) => typeLeft[it.type] > 0,
    () => true,
  ];
  for (const pass of passes) for (const it of items) if (picked.size < count && !picked.has(it) && pass(it)) take(it);
  return items.filter((it) => picked.has(it));
}

type Request = Required<Pick<PracticeOptions, "topics" | "seed" | "existing">> & {
  purpose: "generate" | "mock";
  count: number;
  share: TypeShare;
  difficulty?: Difficulty;
  exam?: ExamFormat;
  concurrency?: number;
  onProgress?: PracticeOptions["onProgress"];
};

type Call = { pages: SourcePage[]; types: TypeShare; topics: TopicQuota[] };

function buildPrompt(plan: StudyPlan, call: Call, body: string, r: Request): string {
  const asks = TYPES.filter((t) => call.types[t] > 0).map((t) => `${call.types[t]} de tipo ${t}`);
  const total = TYPES.reduce((n, t) => n + call.types[t], 0);
  const remembered = r.existing
    .slice(-MAX_REMEMBERED)
    .map((e) => dataField(e.front, 90))
    .join(" | ");
  const context = contextBlock({
    materia: dataField(plan.subject, 120),
    nivel: plan.level,
    temas_existentes: dataField((plan.topics ?? []).join("; "), 1200),
    reparto_por_tema: dataField(call.topics.map((t) => `${t.name}: ${t.count}`).join("; "), 800),
    estilo_del_examen: dataField(r.exam?.style_notes ?? "", 300),
    ya_preguntado: remembered,
  });
  // La dificultad pedida para esta práctica manda sobre la preferencia general de la cuenta.
  const prefs = plan.preferences && r.difficulty ? { ...plan.preferences, difficulty: "automatico" as const } : plan.preferences;
  const options = r.exam && r.exam.options_per_question >= 2 ? r.exam.options_per_question : 4;
  return (
    context +
    `Metodología: ${plan.methodology.name} (${plan.methodology.techniques.join(", ")}).\n` +
    `Genera ${total} preguntas (${asks.join(", ")}) a partir SOLO de estas páginas.` +
    `${call.types.mcq > 0 ? ` Las mcq llevan ${options} opciones.` : ""}\n` +
    (call.topics.length ? "Sigue reparto_por_tema; si las páginas no dan para un tema, usa otro tema que sí esté en ellas.\n" : "Cubre temas distintos de las páginas.\n") +
    (r.exam
      ? "Son preguntas de simulacro: imita la redacción y la exigencia de las páginas tipo examen_pasado y de estilo_del_examen. " +
        "Hasta un tercio pueden ser preguntas de esos exámenes; en las demás evalúa lo mismo con otros datos u otro enfoque.\n"
      : "") +
    (remembered ? "No repitas las preguntas de ya_preguntado.\n" : "") +
    `${DOMAIN_GUIDE[plan.domain]}\n` +
    (r.difficulty ? `${DIFFICULTY_GUIDE[r.difficulty]}\n` : "") +
    `${preferencePrompt(prefs)}${PRACTICE_RULES}\n${body}`
  );
}

function repairItem(it: RawItem): RawItem {
  return {
    ...it,
    front: repairLatex(it.front),
    back: repairLatex(it.back),
    options: it.options.map(repairLatex),
    solution_steps: it.solution_steps.map(repairLatex),
    ...(it.option_notes ? { option_notes: it.option_notes.map(repairLatex) } : {}),
  };
}

async function generateQuestions(llm: LlmClient, pages: SourcePage[], plan: StudyPlan, r: Request): Promise<GenerationResult> {
  const pool = questionPool(pages);
  const exams = pages.filter((p) => p.kind === "past_exam" && !isEmptyPage(p));
  const examBlocks = pool[0]?.kind === "past_exam" ? [] : chunkPages(exams, EXAM_CHARS_PER_CALL);

  const asked = Math.ceil(r.count * ASK_FACTOR);
  const n = callsFor(r.count);
  const sizes = apportion(asked, Array.from({ length: n }, () => 1));
  const quotas = (total: number) => {
    const c = apportion(total, r.topics.map((t) => t.weight));
    return r.topics.map((t, i) => ({ name: t.name, count: c[i] })).filter((t) => t.count > 0);
  };
  const topicsPerCall = splitTopics(quotas(asked), sizes);
  const selected = selectPages(pool, topicsPerCall, CHARS_PER_CALL, r.seed);
  const calls: Call[] = sizes.map((s, i) => ({
    pages: [...selected[i], ...(examBlocks.length ? examBlocks[(i + r.seed) % examBlocks.length] : [])],
    types: countsByType(s, r.share),
    topics: topicsPerCall[i],
  }));

  const { perChunk, failed } = await runChunks(
    llm,
    pages,
    calls,
    (call, body) => ({
      purpose: r.purpose,
      role: "generation",
      system: GUARD,
      user: buildPrompt(plan, call, body, r),
      schema: practiceJsonSchema,
      effort: "medium",
      maxTokens: 20_000,
    }),
    r.concurrency ?? 2,
    r.onProgress,
  );
  if (failed.length === calls.length) throw new LlmError("llm_bad_output", "Ninguna llamada produjo una salida válida.");

  const allowed = new Set<string>(TYPES.filter((t) => r.share[t] > 0));
  const { ok, discarded } = verifyItems(roundRobin(perChunk).filter((x) => allowed.has(x.type)).map(repairItem), new SourceIndex(pages));
  const { kept, removed } = dedupeItems(ok, r.existing);
  const items = pickByQuota(kept, r.count, countsByType(r.count, r.share), quotas(r.count)).map((it) => shuffleOptions(it));
  return { items, discarded, stats: { ...stats(pages, calls.length, 0, failed), duplicates_removed: removed } };
}

/** Ejercicios sueltos para practicar (≤ 20), con el tipo de pregunta que conviene a la materia. */
export async function generateExercises(llm: LlmClient, pages: SourcePage[], plan: StudyPlan, opts: PracticeOptions & { count: number }): Promise<GenerationResult> {
  assertHasText(pages);
  checkCount(opts.count, LIMITS.exercises);
  return generateQuestions(llm, pages, plan, {
    purpose: "generate",
    count: opts.count,
    share: shareOf(plan.domain),
    topics: opts.topics ?? [],
    difficulty: opts.difficulty,
    existing: opts.existing ?? [],
    seed: opts.seed ?? 0,
    concurrency: opts.concurrency,
    onProgress: opts.onProgress,
  });
}

// ---------------------------------------------------------------------------
// Simulacros
// ---------------------------------------------------------------------------

export type MockBlueprint = {
  question_count: number;
  question_types: QuestionType[];
  time_limit_min: number;
  topics: TopicWeight[];
  difficulty: Difficulty | null;
  /** past_exam: imita exámenes pasados; default: formato por materia. */
  based_on: "past_exam" | "default";
  /** Formato tal como se leyó de los exámenes, y de qué archivos: permite reutilizarlo sin otra llamada. */
  exam_format?: ExamFormat;
  exam_sources?: string[];
};

export type MockResult = GenerationResult & { blueprint: MockBlueprint; warnings: string[] };

export type MockOptions = PracticeOptions & {
  /** Sin valor: tantas como el examen pasado (o 20). */
  questionCount?: number;
  timeLimitMin?: number;
  /** Blueprint del último simulacro que imitó un examen, tal como se guardó. */
  previous?: unknown;
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

const examSources = (exams: SourcePage[]) => [...new Set(exams.map((p) => p.sourceId))].sort();

/** Formato guardado, solo si salió de estos mismos exámenes. */
export function reusableFormat(previous: unknown, sources: string[]): ExamFormat | undefined {
  const b = previous as { exam_format?: unknown; exam_sources?: unknown } | null | undefined;
  if (!b || !Array.isArray(b.exam_sources) || b.exam_sources.join() !== sources.join()) return undefined;
  const parsed = examFormatSchema.safeParse(b.exam_format);
  return parsed.success ? parsed.data : undefined;
}

/** Junta los temas del examen con los flojos: un tema flojo pesa más, y si no estaba, entra con peso medio. */
export function mergeWeights(exam: TopicWeight[], weak: TopicWeight[]): TopicWeight[] {
  if (exam.length === 0) return weak;
  if (weak.length === 0) return exam;
  const mean = exam.reduce((s, t) => s + t.weight, 0) / exam.length || 1;
  const boost = new Map(weak.map((t) => [topicKey(t.name), t.weight]));
  const out = exam.map((t) => ({ name: t.name, weight: t.weight * (1 + 2 * (boost.get(topicKey(t.name)) ?? 0)) }));
  const known = new Set(exam.map((t) => topicKey(t.name)));
  return [...out, ...weak.filter((t) => !known.has(topicKey(t.name))).map((t) => ({ name: t.name, weight: mean * t.weight }))];
}

/**
 * Minutos según las preguntas que de verdad salieron (el filtro de citas puede quitar algunas).
 * Con examen pasado se conserva su ritmo: con la mitad de preguntas, la mitad del tiempo.
 */
export function mockMinutes(types: ItemType[], exam?: Pick<ExamFormat, "time_limit_min" | "question_count">, fixed?: number): number {
  const minutes = exam ? (exam.time_limit_min * types.length) / exam.question_count : types.reduce((s, t) => s + MINUTES[t], 0);
  return clamp(Math.round(fixed ?? minutes), 5, 240);
}

/**
 * Simulacro: imita cantidad, tipos, peso por tema, dificultad y ritmo de los exámenes pasados. Sin
 * ellos usa el formato habitual de la materia y lo avisa en warnings.
 */
export async function generateMock(llm: LlmClient, pages: SourcePage[], plan: StudyPlan, opts: MockOptions = {}): Promise<MockResult> {
  assertHasText(pages);
  if (opts.questionCount !== undefined) checkCount(opts.questionCount, LIMITS.mockQuestions);
  const warnings: string[] = [];
  const exams = pages.filter((p) => p.kind === "past_exam" && !isEmptyPage(p));
  const sources = examSources(exams);

  let exam: ExamFormat | undefined;
  if (exams.length) {
    exam = reusableFormat(opts.previous, sources) ?? (await inferExamFormat(llm, exams));
    if (!exam) warnings.push("formato_examen_no_inferido");
  } else {
    warnings.push("sin_examen_pasado");
  }

  const count = clamp(opts.questionCount ?? exam?.question_count ?? 20, 1, LIMITS.mockQuestions);
  if (opts.questionCount === undefined && exam && exam.question_count > LIMITS.mockQuestions) warnings.push("examen_mas_largo_que_el_maximo");
  const share = shareOf(plan.domain, exam);
  const byType = countsByType(count, share);
  const difficulty = opts.difficulty ?? (exam ? LEVELS[exam.difficulty - 1] : undefined);
  const topics = opts.onlyTopics ? (opts.topics ?? []) : mergeWeights(exam?.topics ?? [], opts.topics ?? []);

  const res = await generateQuestions(llm, pages, plan, {
    purpose: "mock",
    count,
    share,
    topics,
    difficulty,
    exam,
    existing: opts.existing ?? [],
    seed: opts.seed ?? 0,
    concurrency: opts.concurrency,
    onProgress: opts.onProgress,
  });
  if (res.items.length < count) warnings.push("menos_preguntas_de_las_pedidas");
  const blueprint: MockBlueprint = {
    question_count: count,
    question_types: TYPES.filter((t) => byType[t] > 0),
    time_limit_min: mockMinutes(res.items.map((i) => i.type), exam, opts.timeLimitMin),
    topics,
    difficulty: difficulty ?? null,
    based_on: exam ? "past_exam" : "default",
    ...(exam ? { exam_format: exam, exam_sources: sources } : {}),
  };
  return { ...res, blueprint, warnings };
}

/** Páginas de todos los exámenes, intercaladas, para que uno largo no tape a los demás. */
function examSample(exams: SourcePage[]): SourcePage[] {
  const byDoc = new Map<string, SourcePage[]>();
  for (const p of exams) byDoc.set(p.sourceId, [...(byDoc.get(p.sourceId) ?? []), p]);
  const out: SourcePage[] = [];
  let used = 0;
  for (const p of roundRobin([...byDoc.values()])) {
    if (out.length && used + p.text.length > EXAM_SAMPLE_CHARS) break;
    out.push(p);
    used += p.text.length;
  }
  return out;
}

/** Lee el formato de los exámenes pasados. Si la salida no sirve, undefined (se usa el de la materia). */
async function inferExamFormat(llm: LlmClient, exams: SourcePage[]): Promise<ExamFormat | undefined> {
  const sample = examSample(exams);
  try {
    const res = await llm.completeJson({
      purpose: "mock",
      role: "planning",
      system: GUARD,
      user:
        "Estas páginas son exámenes pasados de una materia. Describe el formato de un examen típico: número de preguntas, porcentaje de cada " +
        "tipo (opción múltiple, abierta, problema), opciones por pregunta, tiempo en minutos (estímalo si no figura), dificultad y estilo de " +
        "redacción. En topics, lista entre 3 y 12 temas evaluados con el porcentaje de preguntas de cada uno.\n\n" +
        renderPages(sample, docAliases(sample)),
      schema: blueprintJsonSchema,
      effort: "low",
      maxTokens: 4000,
    });
    const parsed = examFormatSchema.safeParse(res.data);
    if (!parsed.success) return undefined;
    // Nombres saneados desde ya: se guardan, se muestran y vuelven al prompt en el siguiente simulacro.
    const topics = parsed.data.topics
      .map((t) => ({ name: cleanTopic(t.name), weight: t.weight }))
      .filter((t) => t.weight > 0 && significantWords(t.name).size > 0);
    return { ...parsed.data, topics };
  } catch (e) {
    if (e instanceof LlmError && !FATAL.has(e.code)) return undefined;
    throw e;
  }
}
