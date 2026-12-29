/**
 * Responde un mensaje del tutor con UNA llamada al modelo. Orquestación sobre un puerto y un
 * LlmClient para poder probarla sin base ni modelo. Sin "server-only": la importa el worker.
 */
import { LlmError, type LlmClient } from "../llm/types";
import type { PromptPreferences } from "../study/preferences";
import { buildPassages, pagesToLoad, prioritize, type PageRef, type PageText, type TutorChunk } from "./passages";
import { buildRequest, replySchema, type FocusItem, type HistoryTurn } from "./prompt";
import type { TutorMode, TutorReply } from "./types";
import { replyText, verifyReply } from "./verify";

export type TutorJob = { id: string; thread_id: string; owner_id: string; seq: number; mode: TutorMode; attempts: number };

export type TutorContext = {
  courseId: string;
  message: string;
  /** Turnos anteriores ya respondidos, del más antiguo al más nuevo. */
  history: { role: "estudiante" | "tutor"; content: string | null; reply: TutorReply | null }[];
  item: (FocusItem & { source: PageRef | null }) | null;
  subject: string;
  level: string;
  preferences: PromptPreferences | null;
};

export interface TutorPort {
  loadContext(job: TutorJob): Promise<TutorContext>;
  search(ownerId: string, courseId: string, query: string, context: string, limit: number): Promise<TutorChunk[]>;
  /** Trozos que cubren esas páginas (score 0), con only_page para enviar solo la página pedida. */
  chunksForPages(ownerId: string, courseId: string, refs: PageRef[]): Promise<TutorChunk[]>;
  pageTexts(ownerId: string, refs: PageRef[]): Promise<PageText[]>;
  finish(job: TutorJob, reply: TutorReply, model: string): Promise<void>;
  fail(job: TutorJob, errorCode: string): Promise<void>;
}

/** Fallo de la base al leer o guardar. */
export class TutorDbError extends Error {}

const SEARCH_LIMIT = 8;
const MAX_PINNED = 2;

/** Páginas que el estudiante ya tiene delante: la del ítem y las citadas en la última respuesta. */
function pinnedPages(ctx: TutorContext): PageRef[] {
  const last = ctx.history.findLast((h) => h.reply)?.reply;
  const refs = [ctx.item?.source ?? null, ...(last?.citations ?? []).map((c) => ("deleted" in c ? null : { upload_id: c.upload_id, page: c.page }))];
  const unique = new Map(refs.filter((r): r is PageRef => r !== null).map((r) => [`${r.upload_id}#${r.page}`, r]));
  return [...unique.values()].slice(0, MAX_PINNED);
}

/** Palabras con las que se pide ayuda: no dicen nada del tema y ensuciarían la búsqueda. */
const REQUEST_WORDS =
  /(?<!\p{L})(mu[eé]str\p{L}*|expl[ií]c\p{L}*|resp(uest|ond)\p{L}*|gu[ií][ae]\p{L}*|ay[uú]d\p{L}*|h[aá]zme|pregunt\p{L}*|d(ame|[ií]me|es)|eleg[ií]|correct[ao]s?|entiend\p{L}*|comprob\p{L}*|material|llegar|pista)(?!\p{L})/giu;

/** Qué buscar: el mensaje sin fórmulas de petición; si no queda tema, la pregunta anterior o el ítem. */
export function searchTerms(message: string, previous: string, item: string): { query: string; context: string } {
  const clean = (s: string) => s.replace(REQUEST_WORDS, " ").replace(/\s+/g, " ").trim();
  const [own, prev] = [clean(message), clean(previous)];
  const hasTopic = /\p{L}{5,}|\p{Lu}{2,}/u.test(own);
  if (hasTopic) return { query: own, context: [prev, item].filter(Boolean).join(" ") };
  return { query: [own, /\p{L}{4,}/u.test(prev) ? prev : "", item].filter(Boolean).join(" "), context: "" };
}

export type TutorOutcome = { status: "hecho" } | { status: "error"; errorCode: string };

export async function answerTutorMessage(port: TutorPort, llm: LlmClient, job: TutorJob, model: string): Promise<TutorOutcome> {
  try {
    const ctx = await port.loadContext(job);
    const previous = ctx.history.findLast((h) => h.role === "estudiante")?.content ?? "";
    const { query, context } = searchTerms(ctx.message, previous, ctx.item ? `${ctx.item.front} ${ctx.item.back}` : "");
    const refs = pinnedPages(ctx);
    const [pinned, found] = await Promise.all([
      refs.length ? port.chunksForPages(job.owner_id, ctx.courseId, refs) : Promise.resolve([]),
      port.search(job.owner_id, ctx.courseId, query, context, SEARCH_LIMIT),
    ]);
    const chunks = prioritize(found, pinned);
    const multi = pagesToLoad(chunks);
    const pages = buildPassages(chunks, multi.length ? await port.pageTexts(job.owner_id, multi) : []);
    if (pages.length === 0) {
      await port.fail(job, "sin_texto");
      return { status: "error", errorCode: "sin_texto" };
    }

    const history: HistoryTurn[] = ctx.history
      .map((h) => ({ role: h.role, text: h.role === "tutor" ? (h.reply ? replyText(h.reply) : "") : (h.content ?? "") }))
      .filter((h) => h.text);
    const res = await llm.completeJson(
      buildRequest({ mode: job.mode, message: ctx.message, pages, history, item: ctx.item, subject: ctx.subject, level: ctx.level, preferences: ctx.preferences }),
    );
    const parsed = replySchema.safeParse(res.data);
    if (!parsed.success) throw new LlmError("llm_bad_output", "La respuesta del tutor no cumple el esquema.");
    await port.finish(job, verifyReply(parsed.data, job.mode, pages, chunks, ctx.message), res.usage.model || model);
    return { status: "hecho" };
  } catch (e) {
    const errorCode = e instanceof LlmError ? e.code : e instanceof TutorDbError ? "db_unavailable" : "tutor_failed";
    // Sin reintento automático: gastaría otra petición. El estudiante decide con "Reintentar".
    await port.fail(job, errorCode).catch(() => undefined);
    return { status: "error", errorCode };
  }
}
