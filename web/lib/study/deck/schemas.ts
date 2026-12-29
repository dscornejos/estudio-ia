import { z } from "zod";
import { MAX_BACK, MAX_FRONT, MAX_TAG, MAX_TAGS } from "./text";
import { wellFormed } from "../../text/invisible";

/** Cuántas tarjetas caben en una petición (create_cards) y cuántas admite una acción en grupo. */
export const BATCH = 200;
export const BULK = 500;
export const PAGE = 50;

const text = z.string().refine((s) => wellFormed(s) === s);
const front = text.trim().min(1).max(MAX_FRONT);
const back = text.trim().min(1).max(MAX_BACK);
const tags = z.array(text.max(MAX_TAG)).max(MAX_TAGS);

export const createSchema = z
  .object({
    origin: z.enum(["propio", "importado"]),
    cards: z.array(z.object({ front, back, tags: tags.optional(), topic_id: z.uuid().optional() }).strict()).min(1).max(BATCH),
  })
  .strict();

export const editSchema = z.object({ front, back, topic_id: z.uuid().nullable(), tags }).strict();

export const bulkSchema = z
  .object({
    ids: z.array(z.uuid()).min(1).max(BULK),
    action: z.enum(["ocultar", "mostrar", "borrar", "mover", "etiquetar", "quitar_etiqueta"]),
    topic_id: z.uuid().nullable().optional(),
    tag: z.string().trim().min(1).max(MAX_TAG).optional(),
  })
  .strict();

export const filterSchema = z.object({
  q: z.string().max(200).optional(),
  /** Id de un tema, o "ninguno" para las que no tienen. */
  topic: z.union([z.uuid(), z.literal("ninguno")]).optional(),
  tag: z.string().max(MAX_TAG).optional(),
  hidden: z.enum(["1"]).optional(),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
export type Filter = z.infer<typeof filterSchema>;

export const filterFrom = (url: string) => filterSchema.safeParse(Object.fromEntries([...new URL(url).searchParams].filter(([, v]) => v !== "")));

/** Parámetros de search_cards() en la base. */
export const searchArgs = (courseId: string, f: Filter, limit: number, offset = f.offset) => ({
  p_course_id: courseId,
  p_query: f.q?.trim() || null,
  p_topic_id: f.topic && f.topic !== "ninguno" ? f.topic : null,
  p_no_topic: f.topic === "ninguno",
  p_tag: f.tag ?? null,
  p_hidden: f.hidden === "1",
  p_limit: limit,
  p_offset: offset,
});

export type CardRow = { id: string; topic_id: string | null; origin: string; format: string; front: string; back: string; tags: string[]; edited: boolean; total: number };
export type CardList = { cards: Omit<CardRow, "total">[]; total: number; tags: { tag: string; cards: number }[] };
