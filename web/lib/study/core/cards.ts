/**
 * Generación de flashcards: pocas llamadas con muchas tarjetas, empezando por el material que aún no
 * tiene. Cada tarjeta se verifica y se guarda en cuanto llega, así que un corte (cuota, red, cierre del
 * worker) no pierde nada: volver a llamar con lo ya guardado en `existing` continúa donde quedó.
 */
import { z } from "zod";
import { LlmError, type LlmClient } from "@/lib/llm/types";
import { ItemStream } from "@/lib/llm/item-stream";
import { preferencePrompt } from "../preferences";
import { CARD_GUIDES } from "./card-guides";
import { polishCard } from "./card-quality";
import { dedupeItems } from "./dedupe";
import { docAliases, renderPages } from "./pages";
import { contextBlock, dataField, FATAL, GUARD, type StudyPlan } from "./pipeline";
import type { SourcePage, StudyItem } from "./types";
import { SourceIndex, verifyItems } from "./verify";
import { cardWindows, pageKey, pickWindows } from "./windows";

export const CARDS_PER_CALL = 20;
const CONCURRENCY = 3;
/** Un material corto no da para más de una tarjeta cada tantos caracteres sin caer en relleno. */
const CHARS_PER_CARD = 120;

export type KnownCard = { front: string; back: string; sourceId?: string | null; page?: number | null };

export type CardOptions = {
  /** Tarjetas que faltan por crear. */
  count: number;
  /** Todas las que ya tiene la materia: no se repiten y dicen qué páginas están cubiertas. */
  existing: KnownCard[];
  /** Guarda un lote ya verificado y devuelve cuántas quedaron guardadas. */
  save: (cards: StudyItem[]) => Promise<number>;
  /** Tope de llamadas al modelo; por defecto las necesarias más una. */
  maxCalls?: number;
  /** Se consulta antes de cada llamada. */
  cancelled?: () => Promise<boolean>;
};

export type CardResult = { created: number; discarded: number; duplicates: number; failures: string[] };

const cardSchema = z.object({
  front: z.string().trim().min(1).max(4000),
  back: z.string().trim().min(1).max(4000),
  format: z.string().max(60).catch(""),
  topic: z.string().optional().catch(undefined),
  doc: z.string().max(20),
  page: z.number().int().min(1),
  quote: z.string().max(2000),
});

function cardsJsonSchema(formats: string[]) {
  return {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            front: { type: "string", description: "Pregunta o frase con hueco; se entiende sin ver el material" },
            back: { type: "string", description: "Respuesta: una idea, de una a dos frases" },
            format: { type: "string", enum: formats },
            topic: { type: "string", description: "Tema dentro de la materia, de 1 a 5 palabras" },
            doc: { type: "string", description: "Atributo doc de la <pagina> citada" },
            page: { type: "integer", description: "Atributo n de la <pagina> citada" },
            quote: { type: "string", description: "Frase literal de esa página, 5 a 25 palabras" },
          },
          required: ["front", "back", "format", "topic", "doc", "page", "quote"],
          additionalProperties: false,
        },
      },
    },
    required: ["items"],
    additionalProperties: false,
  };
}

const CARD_RULES = [
  "Una sola idea por tarjeta, con una única respuesta correcta y concreta.",
  "La pregunta se entiende sola: nombra el concepto y nunca digas «según el texto», «en la página» ni «el autor».",
  "Nada de sí/no, verdadero/falso ni preguntas cuya respuesta ya está en el enunciado.",
  "Elige lo que un profesor preguntaría; ignora anécdotas, bibliografía, encabezados y datos del curso.",
  "Reparte las tarjetas entre todas las páginas y no repitas una idea con otras palabras.",
  "'quote' es una frase de 5 a 25 palabras copiada literalmente de la página 'page' del documento 'doc' que respalda la respuesta. Sin cita literal, no hagas la tarjeta.",
  "No copies más de 50 palabras seguidas del material.",
  "'topic': pocos temas amplios, no uno por tarjeta. Si encaja en uno de temas_existentes, usa ese mismo nombre.",
];

function cardsPrompt(plan: StudyPlan, body: string, n: number, covered: string[]): string {
  const g = CARD_GUIDES[plan.domain];
  return (
    contextBlock({
      materia: dataField(plan.subject, 120),
      nivel: dataField(plan.level, 60),
      temas_existentes: dataField((plan.topics ?? []).join("; "), 1200),
      se_suele_preguntar: dataField((plan.focus ?? []).join("; "), 400),
      ya_cubierto: dataField(covered.join(" | "), 3000),
    }) +
    `Crea ${n} flashcards a partir SOLO de estas páginas, para estudiar con ${plan.methodology.name.toLowerCase()}. ` +
    "Si el material no da para tantas tarjetas buenas, haz menos.\n" +
    preferencePrompt(plan.preferences) +
    `Formatos ('format'):\n${Object.entries(g.formats).map(([k, v]) => `- ${k}: ${v}`).join("\n")}\n` +
    `Para esta materia:\n${g.rules.map((r) => `- ${r}`).join("\n")}\n` +
    `Reglas:\n${CARD_RULES.map((r) => `- ${r}`).join("\n")}\n` +
    (covered.length ? "- 'ya_cubierto' lista preguntas que el estudiante ya tiene: pregunta otras cosas.\n" : "") +
    `Ejemplo del estilo (no lo copies): ${JSON.stringify(g.good)}\n\n${body}`
  );
}

const chars = (w: SourcePage[]) => w.reduce((s, p) => s + p.text.length, 0);
const callsFor = (n: number) => Math.ceil(n / CARDS_PER_CALL);

export async function generateCards(llm: LlmClient, pages: SourcePage[], plan: StudyPlan, opts: CardOptions): Promise<CardResult> {
  const windows = cardWindows(pages);
  const known: KnownCard[] = [...opts.existing];
  const perPage = new Map<string, number>();
  const count = (sourceId: string, page: number) => perPage.set(pageKey({ sourceId, page }), (perPage.get(pageKey({ sourceId, page })) ?? 0) + 1);
  for (const k of known) if (k.sourceId && k.page) count(k.sourceId, k.page);

  const result: CardResult = { created: 0, discarded: 0, duplicates: 0, failures: [] };
  const missing = () => opts.count - result.created;
  const maxCalls = opts.maxCalls ?? callsFor(opts.count) + 1;
  let calls = 0;
  let succeeded = false;

  // Los guardados van de uno en uno: dos llamadas en paralelo no pueden colar la misma tarjeta.
  let queue: Promise<void> = Promise.resolve();
  let saveError: { e: unknown } | undefined;
  const store = (cards: StudyItem[], limit: () => number, onSaved: (n: number) => void, spare: StudyItem[]) => {
    queue = queue.then(async () => {
      if (saveError) return;
      const { kept, removed } = dedupeItems(cards, known);
      result.duplicates += removed;
      const room = Math.max(0, Math.min(limit(), missing()));
      spare.push(...kept.slice(room));
      const batch = kept.slice(0, room);
      if (!batch.length) return;
      try {
        const n = await opts.save(batch);
        result.created += n;
        result.discarded += batch.length - n;
        onSaved(n);
      } catch (e) {
        saveError = { e };
        return;
      }
      for (const c of batch) {
        known.push({ front: c.front, back: c.back, sourceId: c.source.source_id, page: c.source.page });
        count(c.source.source_id, c.source.page);
      }
    });
    return queue;
  };

  async function callWindow(window: SourcePage[], share: number, spare: StudyItem[]) {
    const index = new SourceIndex(window, docAliases(window));
    const covered = known.filter((k) => k.sourceId && window.some((p) => p.sourceId === k.sourceId && p.page === k.page)).map((k) => k.front);
    // Se pide un poco de más porque la verificación descarta algunas.
    const ask = Math.min(Math.ceil(share * 1.15) + 1, Math.max(3, Math.ceil(chars(window) / CHARS_PER_CARD)));
    let saved = 0;
    const accept = (raw: unknown[]) => {
      if (!raw.length) return;
      const good = [];
      for (const r of raw) {
        const parsed = cardSchema.safeParse(r);
        const card = parsed.success ? polishCard(parsed.data) : null;
        if (card) good.push({ ...card, type: "flashcard" as const, origin: "inspirado" as const, options: [], solution_steps: [] });
        else result.discarded++;
      }
      const { ok, discarded } = verifyItems(good, index);
      result.discarded += discarded.length;
      if (ok.length) void store(ok, () => share - saved, (n) => (saved += n), spare);
    };

    const stream = new ItemStream();
    const res = await llm.completeJson({
      purpose: "generate",
      role: "generation",
      system: GUARD,
      user: cardsPrompt(plan, renderPages(window, index.aliases), ask, covered),
      schema: cardsJsonSchema(Object.keys(CARD_GUIDES[plan.domain].formats)),
      // Extraer tarjetas con cita necesita poco razonamiento; es lo que más alarga cada llamada.
      effort: "low",
      onText: (text) => accept(stream.push(text)),
    });
    const items = (res.data as { items?: unknown })?.items;
    if (!Array.isArray(items)) throw new LlmError("llm_bad_output", "La salida no cumple el esquema de tarjetas.");
    accept(items.slice(stream.count));
  }

  while (windows.length && missing() > 0 && calls < maxCalls) {
    if (await opts.cancelled?.()) return result;
    const before = result.created;
    const want = missing();
    const picked = pickWindows(windows, perPage, Math.min(callsFor(want), maxCalls - calls));
    calls += picked.length;
    const total = picked.reduce((n, w) => n + chars(w), 0);
    const spare: StudyItem[] = [];
    let fatal: LlmError | undefined;
    let aborted: { e: unknown } | undefined;
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, picked.length) }, async () => {
        while (!fatal && !aborted && !saveError && next < picked.length) {
          const w = picked[next++];
          const share = Math.min(CARDS_PER_CALL, Math.ceil((want * chars(w)) / total));
          try {
            await callWindow(w, share, spare);
            succeeded = true;
          } catch (e) {
            if (!(e instanceof LlmError)) {
              aborted ??= { e };
              return;
            }
            result.failures.push(e.code);
            if (FATAL.has(e.code)) fatal ??= e;
          }
        }
      }),
    );
    await queue;
    // Lo que sobró de un bloque completa lo que faltó en otro, sin gastar otra llamada.
    if (spare.length) await store(spare.splice(0), () => Infinity, () => {}, []);
    if (saveError) throw (saveError as { e: unknown }).e;
    if (aborted) throw (aborted as { e: unknown }).e;
    if (fatal) throw fatal;
    if (result.created === before) break;
    // Por pocas tarjetas que falten no vale la pena otra petición.
    if (missing() <= opts.count * 0.2) break;
  }
  if (!succeeded && result.created === 0 && result.failures.length) {
    throw new LlmError(result.failures[0] as LlmError["code"], "Ninguna llamada produjo tarjetas.");
  }
  return result;
}
