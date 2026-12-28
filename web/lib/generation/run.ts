/**
 * Trabajos de generación (FU-06): plan de estudio, flashcards, ejercicios y simulacros.
 * Los ejecuta el worker con la clave de servicio; aquí solo la orquestación, sobre un puerto
 * (base de datos) y un LlmClient, para poder probarla con FakeLlm y un puerto en memoria.
 * Sin "server-only": lo importa el worker (Node) además de Next.
 */
import type { LlmClient } from "../llm/types";
import { JobPaused } from "../llm/resumable";
import { LlmError } from "../llm/types";
import { classifyMaterial, generateItems, generateMock, StudyInputError } from "../study/core/pipeline";
import type { StudyPlan } from "../study/core/pipeline";
import type { SourcePage, StudyItem } from "../study/core/types";
import type { StudyPreferences } from "../study/preferences";
import { chooseMethodology } from "../study/core/methodology";

export type GenerationKind = "plan" | "flashcards" | "exercises" | "mock";

export type GenerationJob = {
  id: string;
  owner_id: string;
  course_id: string;
  kind: GenerationKind;
  params: { count?: number; time_limit_min?: number; topic_id?: string };
  attempts: number;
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
};

export type ItemRow = {
  type: StudyItem["type"];
  format: string;
  origin: StudyItem["origin"];
  body: { front: string; back: string; options: string[]; solution_steps: string[] };
  source_chunk_id: string;
  source_upload_id: string;
  source_page: number;
  source_quote: string;
  topic_id: string | null;
  in_mock: boolean;
  /** Nombre del tema que propuso el modelo; quien guarda lo resuelve a topic_id. */
  topic_name: string;
};

export type JobResult = { created: number; discarded: number; warnings: string[]; pages_without_text: number; duplicates?: number };

/** Etapas visibles para la persona: el progreso (0-100) del trabajo se reparte así. */
export const PROGRESS = { loaded: 5, planning: 10, planned: 20, generated: 90, saving: 95 } as const;

export interface GenerationPort {
  /** Páginas con texto de los archivos listos de la materia (solo del dueño). */
  loadPages(ownerId: string, courseId: string, topicId?: string): Promise<MaterialPage[]>;
  latestPlan(ownerId: string, courseId: string): Promise<SavedPlan | null>;
  /** Nombres de los temas del curso. */
  topicNames(ownerId: string, courseId: string): Promise<string[]>;
  /** Preferencias de estudio de la cuenta, o null si no eligió ninguna. */
  preferences(ownerId: string): Promise<StudyPreferences | null>;
  savePlan(job: GenerationJob, plan: StudyPlan, model: string): Promise<string>;
  saveItems(job: GenerationJob, items: ItemRow[], model: string): Promise<string[]>;
  saveMock(
    job: GenerationJob,
    mock: { title: string; blueprint: unknown; time_limit_min: number; warnings: string[] },
    itemIds: string[],
  ): Promise<string>;
  countMocks(ownerId: string, courseId: string): Promise<number>;
  /** Anverso y reverso de las tarjetas/ejercicios ya guardados, para no repetirlos. */
  existingItems(ownerId: string, courseId: string, kind: "flashcards" | "exercises"): Promise<{ front: string; back: string }[]>;
  /** Avance del trabajo (0-100). Es informativo: un fallo aquí no debe romper la generación. */
  setProgress(jobId: string, progress: number): Promise<void>;
  finish(jobId: string, resultRef: string | null, result: JobResult): Promise<void>;
  fail(jobId: string, errorCode: string, retryInSeconds: number | null): Promise<void>;
}

export const MAX_GENERATION_ATTEMPTS = 3;

export type GenerationOutcome =
  | { status: "hecho"; resultRef: string | null; result: JobResult }
  | { status: "error"; errorCode: string; retry: boolean }
  /** Se acabó el tiempo del tramo: quien llama devuelve el trabajo a la cola. */
  | { status: "pausado" };

/** Códigos de error que vale la pena reintentar (el proveedor falló, no el material). */
const RETRYABLE = new Set(["llm_unavailable", "llm_rate_limited", "llm_truncated", "llm_bad_output", "db_unavailable"]);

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
      body: { front: it.front, back: it.back, options: it.options, solution_steps: it.solution_steps },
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

export async function runGenerationJob(
  port: GenerationPort,
  llm: LlmClient,
  job: GenerationJob,
  model: string,
): Promise<GenerationOutcome> {
  let last = 0;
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
    plan.preferences = await port.preferences(job.owner_id).catch(() => null);
    plan.topics = await port.topicNames(job.owner_id, job.course_id).catch(() => []);
    await progress(PROGRESS.planned);
    const topicId = job.params.topic_id ?? null;
    if (job.kind === "mock") {
      const res = await generateMock(llm, pages, plan, {
        questionCount: job.params.count,
        timeLimitMin: job.params.time_limit_min,
        onProgress,
      });
      await progress(PROGRESS.saving);
      const { rows, unresolved } = toItemRows(res.items, pages, topicId, true);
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

    const kind = job.kind === "flashcards" ? "flashcards" : "exercises";
    // Si no se pueden leer las existentes, se genera igual (la deduplicación interna sigue activa).
    const existing = await port.existingItems(job.owner_id, job.course_id, kind).catch(() => []);
    const res = await generateItems(llm, pages, plan, {
      mode: kind,
      count: job.params.count ?? 10,
      existing,
      onProgress,
    });
    await progress(PROGRESS.saving);
    const { rows, unresolved } = toItemRows(res.items, pages, topicId);
    const warnings = rows.length === 0 ? ["sin_items"] : [];
    if (rows.length) await port.saveItems(job, rows, model);
    const result = { created: rows.length, discarded: res.discarded.length + unresolved, warnings, pages_without_text: res.stats.pages_without_text.length, duplicates: res.stats.duplicates_removed ?? 0 };
    await port.finish(job.id, null, result);
    return { status: "hecho", resultRef: null, result };
  } catch (e) {
    if (e instanceof JobPaused) return { status: "pausado" };
    const code = errorCode(e);
    const retry = RETRYABLE.has(code) && job.attempts < MAX_GENERATION_ATTEMPTS;
    // Si tampoco se puede marcar el fallo, el trabajo queda en curso y claim_job lo retoma o lo cierra.
    await port.fail(job.id, code, retry ? 60 * 2 ** job.attempts : null).catch(() => undefined);
    return { status: "error", errorCode: code, retry };
  }
}
