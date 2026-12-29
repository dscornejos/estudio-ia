/**
 * Trabajos de generación (FU-06): plan de estudio, flashcards, ejercicios y simulacros.
 * Los ejecuta el worker con la clave de servicio; aquí solo la orquestación, sobre un puerto
 * (base de datos) y un LlmClient, para poder probarla con FakeLlm y un puerto en memoria.
 * Sin "server-only": lo importa el worker (Node) además de Next.
 */
import type { LlmClient } from "../llm/types";
import { JobPaused } from "../llm/resumable";
import { LlmError } from "../llm/types";
import { classifyMaterial, StudyInputError } from "../study/core/pipeline";
import { generateExercises, generateMock, type Difficulty } from "../study/core/practice";
import type { TopicWeight } from "../study/core/select";
import type { StudyPlan } from "../study/core/pipeline";
import { generateCards, type KnownCard } from "../study/core/cards";
import { generateSheet, type SheetBody, type SheetInput, type SheetSource } from "../study/core/sheet";
import type { SourcePage, StudyItem } from "../study/core/types";
import type { PromptPreferences } from "../study/preferences";
import { chooseMethodology } from "../study/core/methodology";
import { newTopics } from "../study/core/topics";

export type GenerationKind = "plan" | "flashcards" | "exercises" | "mock" | "sheet";

/** Opciones de ejercicios y simulacros (enqueue_practice). */
export type PracticeParams = {
  /** flojos: más peso a los temas donde peor va. */
  focus?: "flojos";
  /** Practicar un solo tema, o el tema de la ficha. */
  focus_topic_id?: string;
  difficulty?: Difficulty;
  /** Tantas preguntas como el examen pasado. */
  like_exam?: boolean;
};

/** Lo que se sabe de la práctica anterior del curso. */
export type PracticeContext = {
  /** Temas flojos; peso 0-1, mayor cuanto más flojo. */
  weak: TopicWeight[];
  /** Nombre del tema elegido, si se eligió uno. */
  focusTopic: string | null;
  /** Blueprint del último simulacro que imitó un examen pasado. */
  previousBlueprint: unknown;
  /** Ejercicios y simulacros ya generados: rota las páginas. */
  generations: number;
};

export type GenerationJob = {
  id: string;
  owner_id: string;
  course_id: string;
  kind: GenerationKind;
  params: { count?: number; time_limit_min?: number; topic_id?: string } & PracticeParams;
  attempts: number;
  /** Cuándo se pidió; acota cuántos días puede seguir en pausa por cuota. */
  created_at?: string;
  /** Avance con el que quedó, si se retoma. */
  progress?: number;
};

/** Página del material listo, con el trozo que la contiene (para guardar la cita). */
export type MaterialPage = SourcePage & {
  chunks: { id: string; page_start: number; page_end: number; content: string; topic_id: string | null }[];
};

/** Plan vigente tal como se guardó (o null si no hay). */
export type SavedPlan = {
  subject: string;
  domain: string;
  level: string;
  confidence: number;
  rationale: string;
  topics?: string[];
  focus?: string[];
};

/** Tarjeta que la materia ya tiene, con su página y el trabajo que la creó. */
export type SavedCard = KnownCard & { jobId: string | null };

export type ItemRow = {
  type: StudyItem["type"];
  format: string;
  origin: StudyItem["origin"];
  body: { front: string; back: string; options: string[]; solution_steps: string[]; option_notes?: string[]; difficulty?: number };
  source_chunk_id: string;
  source_upload_id: string;
  source_page: number;
  source_quote: string;
  topic_id: string | null;
  in_mock: boolean;
  /** Nombre del tema que propuso el modelo; quien guarda lo resuelve a topic_id. */
  topic_name: string;
};

export type JobResult = { created: number; discarded: number; warnings: string[]; pages_without_text: number; duplicates?: number; requested?: number };

/** Etapas visibles para la persona: el progreso (0-100) del trabajo se reparte así. */
export const PROGRESS = { loaded: 5, planning: 10, planned: 20, generated: 90, saving: 95 } as const;

export interface GenerationPort {
  /** Páginas con texto de los archivos listos de la materia (solo del dueño). */
  loadPages(ownerId: string, courseId: string, topicId?: string): Promise<MaterialPage[]>;
  latestPlan(ownerId: string, courseId: string): Promise<SavedPlan | null>;
  /** Nombres de los temas del curso. */
  topicNames(ownerId: string, courseId: string): Promise<string[]>;
  /** Preferencias de la cuenta más lo aprendido de cómo falla en esta materia; null si no hay nada. */
  preferences(ownerId: string, courseId: string): Promise<PromptPreferences | null>;
  savePlan(job: GenerationJob, plan: StudyPlan, model: string): Promise<string>;
  saveItems(job: GenerationJob, items: ItemRow[], model: string): Promise<string[]>;
  saveMock(
    job: GenerationJob,
    mock: { title: string; blueprint: unknown; time_limit_min: number; warnings: string[] },
    itemIds: string[],
  ): Promise<string>;
  /** Tema de la ficha y las páginas que ya citan sus ítems; null si el tema ya no existe. */
  sheetTopic(job: GenerationJob): Promise<SheetInput | null>;
  /** Guarda la ficha; un reintento del mismo trabajo reemplaza la suya. */
  saveSheet(job: GenerationJob, sheet: { body: SheetBody; sources: SheetSource[] }, model: string): Promise<string>;
  countMocks(ownerId: string, courseId: string): Promise<number>;
  /** Anverso y reverso de lo ya guardado de ese tipo, del más antiguo al más nuevo, para no repetirlo. */
  existingItems(ownerId: string, courseId: string, kind: "flashcards" | "exercises" | "mock"): Promise<{ front: string; back: string }[]>;
  /** Avance del trabajo (0-100). Es informativo: un fallo aquí no debe romper la generación. */
  /** Contexto para ejercicios y simulacros. */
  practiceContext(job: GenerationJob): Promise<PracticeContext>;
  setProgress(jobId: string, progress: number, result?: JobResult): Promise<void>;
  /** Flashcards de la materia (también las ocultas), para no repetirlas y retomar un trabajo a medias. */
  savedCards(ownerId: string, courseId: string): Promise<SavedCard[]>;
  /** Agrega tarjetas al trabajo sin tocar las que ya guardó. Devuelve cuántas. */
  appendCards(job: GenerationJob, items: ItemRow[], model: string): Promise<number>;
  /** false si la persona lo canceló mientras corría. */
  isActive(jobId: string): Promise<boolean>;
  /** Deja el trabajo en espera hasta `until` sin gastar uno de sus intentos. */
  pause(job: GenerationJob, errorCode: string, until: Date): Promise<void>;
  finish(jobId: string, resultRef: string | null, result: JobResult): Promise<void>;
  fail(jobId: string, errorCode: string, retryInSeconds: number | null): Promise<void>;
}

export const MAX_GENERATION_ATTEMPTS = 3;

export type GenerationOutcome =
  | { status: "hecho"; resultRef: string | null; result: JobResult }
  | { status: "error"; errorCode: string; retry: boolean }
  /** Se acabó el tiempo del tramo: quien llama devuelve el trabajo a la cola. advanced: guardó tarjetas nuevas. */
  | { status: "tramo"; advanced: boolean }
  /** Cuota diaria agotada: sigue solo a partir de `until`. */
  | { status: "pausado"; errorCode: string; until: Date };

/** Códigos de error que vale la pena reintentar (el proveedor falló, no el material). */
const RETRYABLE = new Set(["llm_unavailable", "llm_rate_limited", "llm_truncated", "llm_bad_output", "llm_interrupted", "db_unavailable"]);

/** Una generación en pausa por cuota se abandona si pasaron estos días sin poder terminarla. */
const MAX_PAUSED_DAYS = 7;
/** Si el proveedor no dice cuándo se renueva la cuota. */
const DEFAULT_PAUSE_MS = 6 * 3_600_000;

/** Hasta cuándo esperar, o null si este error no se arregla esperando (o ya se esperó demasiado). */
function pauseUntil(e: unknown, job: GenerationJob, now = Date.now()): Date | null {
  if (!(e instanceof LlmError) || e.code !== "llm_quota_day") return null;
  if (job.created_at && now - Date.parse(job.created_at) > MAX_PAUSED_DAYS * 86_400_000) return null;
  return e.retryAt ?? new Date(now + DEFAULT_PAUSE_MS);
}

/** Minúsculas, sin tildes y con espacios simples: para buscar la cita dentro del trozo. */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Resuelve el trozo que contiene la cita (contrato: la cita debe aparecer en ese trozo). Con filtro
 * de tema, solo vale un trozo de ese tema. Sin trozo no hay ítem (cero invención).
 */
export function toItemRows(
  items: StudyItem[],
  pages: MaterialPage[],
  topicId: string | null,
  inMock = false,
): { rows: ItemRow[]; unresolved: number } {
  const byKey = new Map(pages.map((p) => [`${p.sourceId}:${p.page}`, p]));
  const rows: ItemRow[] = [];
  let unresolved = 0;
  for (const it of items) {
    const page = byKey.get(`${it.source.source_id}:${it.source.page}`);
    const quote = normalize(it.source.quote);
    const chunk = page?.chunks.find(
      (c) =>
        c.page_start <= it.source.page &&
        it.source.page <= c.page_end &&
        (!topicId || c.topic_id === topicId) &&
        normalize(c.content).includes(quote),
    );
    if (!page || !chunk) {
      unresolved++;
      continue;
    }
    rows.push({
      type: it.type,
      format: /^[a-z0-9_]{0,40}$/.test(it.format) ? it.format : "",
      origin: it.origin,
      body: {
        front: it.front,
        back: it.back,
        options: it.options,
        solution_steps: it.solution_steps,
        ...(it.option_notes ? { option_notes: it.option_notes } : {}),
        ...(it.difficulty ? { difficulty: it.difficulty } : {}),
      },
      source_chunk_id: chunk.id,
      source_upload_id: it.source.source_id,
      source_page: it.source.page,
      source_quote: it.source.quote,
      topic_id: topicId,
      in_mock: inMock,
      topic_name: it.topic ?? "",
    });
  }
  return { rows, unresolved };
}

/** Un plan guardado vuelve a ser StudyPlan; la metodología sale siempre de la tabla determinista. */
export function planFromSaved(saved: SavedPlan): StudyPlan {
  // Un plan corregido por el estudiante manda aunque la confianza del modelo fuera baja.
  const { domain, methodology } = chooseMethodology(saved.domain, 1);
  return {
    subject: saved.subject,
    domain,
    proposed_domain: saved.domain,
    level: saved.level,
    language: "es",
    confidence: saved.confidence,
    rationale: saved.rationale,
    methodology,
    fallback_used: domain === "general",
    topics: saved.topics ?? [],
    focus: saved.focus ?? [],
  };
}

/** Fallo de la base al leer o guardar: se reintenta. */
export class DbError extends Error {
  readonly code = "db_unavailable";
}

function errorCode(e: unknown): string {
  if (e instanceof LlmError) return e.code;
  if (e instanceof StudyInputError) return e.code;
  if (e instanceof DbError) return e.code;
  return "generation_failed";
}

/** Opciones de práctica a partir de lo pedido y de lo ya hecho. Si algo no se puede leer, se genera sin ello. */
async function practiceOptions(port: GenerationPort, job: GenerationJob, kind: "exercises" | "mock") {
  const none: PracticeContext = { weak: [], focusTopic: null, previousBlueprint: null, generations: 0 };
  const [ctx, existing] = await Promise.all([
    port.practiceContext(job).catch(() => none),
    port.existingItems(job.owner_id, job.course_id, kind).catch(() => []),
  ]);
  const topics = ctx.focusTopic ? [{ name: ctx.focusTopic, weight: 1 }] : job.params.focus === "flojos" ? ctx.weak : [];
  return {
    options: { topics, onlyTopics: ctx.focusTopic !== null, difficulty: job.params.difficulty, existing, seed: ctx.generations },
    focusTopic: ctx.focusTopic,
    previousBlueprint: ctx.previousBlueprint,
  };
}

/** Al practicar un solo tema, todo queda en ese tema aunque el modelo lo nombre distinto. */
const withTopic = (items: StudyItem[], topic: string | null) => (topic ? items.map((it) => ({ ...it, topic })) : items);

export async function runGenerationJob(
  port: GenerationPort,
  llm: LlmClient,
  job: GenerationJob,
  model: string,
): Promise<GenerationOutcome> {
  let last = job.progress ?? 0;
  const progress = (n: number) => {
    const v = Math.min(99, Math.max(last, Math.round(n)));
    if (v === last) return Promise.resolve();
    last = v;
    return port.setProgress(job.id, v).catch(() => undefined);
  };
  // Cada bloque del modelo que termina empuja la barra entre "plan listo" y "generado".
  const onProgress = (done: number, total: number) => {
    void progress(PROGRESS.planned + ((PROGRESS.generated - PROGRESS.planned) * done) / Math.max(1, total));
  };
  /** Tarjetas ya guardadas por este trabajo: si algo falla después, no se pierden. */
  let partial: JobResult | null = null;
  let advanced = false;
  try {
    const pages = await port.loadPages(job.owner_id, job.course_id, job.params.topic_id);
    await progress(PROGRESS.loaded);
    const withText = pages.filter((p) => p.text.trim().length >= 20);
    if (withText.length === 0) {
      await port.fail(job.id, "sin_texto", null);
      return { status: "error", errorCode: "sin_texto", retry: false };
    }

    // Plan: se clasifica el material; las demás generaciones reutilizan el plan vigente o lo crean.
    let plan: StudyPlan;
    const saved = job.kind === "plan" ? null : await port.latestPlan(job.owner_id, job.course_id);
    if (saved) {
      plan = planFromSaved(saved);
    } else {
      await progress(PROGRESS.planning);
      plan = await classifyMaterial(llm, pages);
      await progress(PROGRESS.planned);
      const planId = await port.savePlan(job, plan, model);
      if (job.kind === "plan") {
        const result = { created: 1, discarded: 0, warnings: plan.fallback_used ? ["metodologia_general"] : [], pages_without_text: pages.length - withText.length };
        await port.finish(job.id, planId, result);
        return { status: "hecho", resultRef: planId, result };
      }
    }

    // Las preferencias mejoran el resultado pero no son imprescindibles: si no se leen, se sigue sin ellas.
    plan.preferences = await port.preferences(job.owner_id, job.course_id).catch(() => null);
    // Temas con contenido primero; luego los que detectó el plan y aún no tienen nada.
    const names = await port.topicNames(job.owner_id, job.course_id).catch(() => []);
    plan.topics = [...names, ...newTopics(plan.topics ?? [], names)];
    await progress(PROGRESS.planned);
    if (job.kind === "sheet") {
      const input = await port.sheetTopic(job);
      const sheet = input && (await generateSheet(llm, pages, plan, input));
      if (!sheet) {
        const code = input ? "sin_items" : "sin_tema";
        await port.fail(job.id, code, null);
        return { status: "error", errorCode: code, retry: false };
      }
      // La nueva sustituye a la vigente: si se canceló, no se toca.
      if (!(await port.isActive(job.id).catch(() => true))) return { status: "error", errorCode: "cancelado", retry: false };
      await progress(PROGRESS.saving);
      const sheetId = await port.saveSheet(job, { body: sheet.body, sources: sheet.sources }, model);
      const result = { created: 1, discarded: sheet.discarded, warnings: [], pages_without_text: pages.length - withText.length };
      await port.finish(job.id, sheetId, result);
      return { status: "hecho", resultRef: sheetId, result };
    }
    const topicId = job.params.topic_id ?? null;
    if (job.kind === "mock") {
      const practice = await practiceOptions(port, job, "mock");
      const res = await generateMock(llm, pages, plan, {
        ...practice.options,
        questionCount: job.params.like_exam ? undefined : job.params.count,
        timeLimitMin: job.params.time_limit_min,
        previous: practice.previousBlueprint,
        onProgress,
      });
      await progress(PROGRESS.saving);
      const { rows, unresolved } = toItemRows(withTopic(res.items, practice.focusTopic), pages, topicId, true);
      if (rows.length === 0) {
        await port.fail(job.id, "sin_items", null);
        return { status: "error", errorCode: "sin_items", retry: false };
      }
      const ids = await port.saveItems(job, rows, model);
      const n = (await port.countMocks(job.owner_id, job.course_id)) + 1;
      const mockId = await port.saveMock(
        job,
        {
          title: `Simulacro ${n}`,
          blueprint: res.blueprint,
          time_limit_min: Math.min(240, Math.max(5, res.blueprint.time_limit_min)),
          warnings: res.warnings,
        },
        ids,
      );
      const result = { created: rows.length, discarded: res.discarded.length + unresolved, warnings: res.warnings, pages_without_text: res.stats.pages_without_text.length, duplicates: res.stats.duplicates_removed ?? 0 };
      await port.finish(job.id, mockId, result);
      return { status: "hecho", resultRef: mockId, result };
    }

    if (job.kind === "flashcards") {
      const requested = job.params.count ?? 10;
      const existing = await port.savedCards(job.owner_id, job.course_id);
      const before = existing.filter((c) => c.jobId === job.id).length;
      const state: JobResult = { created: before, discarded: 0, warnings: [], pages_without_text: pages.length - withText.length, duplicates: 0, requested };
      if (before > 0) partial = state;
      if (before < requested) {
        const res = await generateCards(llm, withText, plan, {
          count: requested - before,
          existing,
          cancelled: async () => !(await port.isActive(job.id).catch(() => true)),
          save: async (cards) => {
            const { rows } = toItemRows(cards, pages, topicId);
            const n = rows.length ? await port.appendCards(job, rows, model) : 0;
            state.created += n;
            if (n > 0) advanced = true;
            if (state.created > 0) partial = state;
            last = Math.min(99, Math.round(PROGRESS.planned + ((PROGRESS.generated - PROGRESS.planned) * state.created) / requested));
            await port.setProgress(job.id, last, state).catch(() => undefined);
            return n;
          },
        });
        state.discarded = res.discarded;
        state.duplicates = res.duplicates;
      }
      if (state.created === 0) state.warnings.push("sin_items");
      await port.finish(job.id, null, state);
      return { status: "hecho", resultRef: null, result: state };
    }

    // Queda "exercises".
    const practice = await practiceOptions(port, job, "exercises");
    const res = await generateExercises(llm, pages, plan, { ...practice.options, count: job.params.count ?? 10, onProgress });
    await progress(PROGRESS.saving);
    const { rows, unresolved } = toItemRows(withTopic(res.items, practice.focusTopic), pages, topicId);
    if (rows.length) await port.saveItems(job, rows, model);
    const result = { created: rows.length, discarded: res.discarded.length + unresolved, warnings: rows.length ? [] : ["sin_items"], pages_without_text: res.stats.pages_without_text.length, duplicates: res.stats.duplicates_removed ?? 0 };
    await port.finish(job.id, null, result);
    return { status: "hecho", resultRef: null, result };
  } catch (e) {
    if (e instanceof JobPaused) return { status: "tramo", advanced };
    const code = errorCode(e);
    const until = pauseUntil(e, job);
    if (until) {
      await port.pause(job, code, until).catch(() => undefined);
      return { status: "pausado", errorCode: code, until };
    }
    const retry = RETRYABLE.has(code) && job.attempts < MAX_GENERATION_ATTEMPTS;
    if (!retry && partial) {
      // Mejor entregar las tarjetas que sí salieron que mostrar un error.
      const result: JobResult = { ...(partial as JobResult), warnings: ["incompleto"] };
      const saved = await port.finish(job.id, null, result).then(() => true, () => false);
      if (saved) return { status: "hecho", resultRef: null, result };
    }
    // Si tampoco se puede marcar el fallo, el trabajo queda en curso y claim_job lo retoma o lo cierra.
    await port.fail(job.id, code, retry ? 60 * 2 ** job.attempts : null).catch(() => undefined);
    return { status: "error", errorCode: code, retry };
  }
}
