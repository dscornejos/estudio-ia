/** Formas de las láminas y los mapas conceptuales. Las usan la API y las pantallas. */
import { z } from "zod";

export const MAX_REGIONS = 80;
export const MAX_NODES = 60;
export const MAX_LINKS = 120;
/** Tope de la imagen ya reducida; el mismo del bucket y de create_diagram(). */
export const MAX_DIAGRAM_BYTES = 3 * 1024 * 1024;

const id = z.string().regex(/^[a-z0-9]{1,16}$/);
const unit = z.number().min(0).max(1);
/** Lado mínimo de un recuadro, como parte de la imagen. */
export const MIN_SIDE = 0.002;
const title = z.string().trim().min(1).max(120);

export const regionSchema = z.object({ id, x: unit, y: unit, w: z.number().min(MIN_SIDE).max(1), h: z.number().min(MIN_SIDE).max(1), label: z.string().trim().max(120) }).strict();
export type Region = z.infer<typeof regionSchema>;

const unique = (xs: { id: string }[]) => new Set(xs.map((x) => x.id)).size === xs.length;
export const regionsSchema = z.array(regionSchema).max(MAX_REGIONS).refine(unique);

const nodeSchema = z.object({ id, text: z.string().trim().min(1).max(80), x: z.number().min(-20000).max(20000).optional(), y: z.number().min(-20000).max(20000).optional() }).strict();
const linkSchema = z.object({ id, from: id, to: id, text: z.string().trim().max(60) }).strict();
export type MapNode = z.infer<typeof nodeSchema>;
export type MapLink = z.infer<typeof linkSchema>;
export type Graph = { nodes: MapNode[]; links: MapLink[] };

export const graphSchema = z
  .object({ nodes: z.array(nodeSchema).max(MAX_NODES).refine(unique), links: z.array(linkSchema).max(MAX_LINKS).refine(unique) })
  .strict()
  .refine((g) => {
    const ids = new Set(g.nodes.map((n) => n.id));
    return g.links.every((l) => l.from !== l.to && ids.has(l.from) && ids.has(l.to));
  }, "un enlace apunta a un concepto que no existe");

const topic_id = z.uuid().nullable();
export const createDiagramSchema = z.object({ title, topic_id: topic_id.default(null), upload_id: z.uuid().nullable().default(null), page: z.int().min(1).nullable().default(null), regions: regionsSchema.default([]) }).strict();
/** results: cómo salió cada recuadro al practicar, de 0 a 1. */
export const updateDiagramSchema = z
  .object({ title, topic_id, regions: regionsSchema, results: z.record(id, unit) })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0);
export const createMapSchema = z.object({ title, topic_id: topic_id.default(null), graph: graphSchema.default({ nodes: [], links: [] }) }).strict();
export const updateMapSchema = z.object({ title, topic_id, graph: graphSchema, score: unit }).partial().strict().refine((v) => Object.keys(v).length > 0);

export type RegionProgress = Record<string, { score: number; at: string }>;
export type Diagram = {
  id: string;
  title: string;
  topic_id: string | null;
  upload_id: string | null;
  page: number | null;
  width: number;
  height: number;
  regions: Region[];
  progress: RegionProgress;
  practiced_at: string | null;
};
export type ConceptMap = { id: string; title: string; topic_id: string | null; graph: Graph; last_score: number | null; practiced_at: string | null };

export const DIAGRAM_COLUMNS = "id, title, topic_id, upload_id, page, width, height, regions, progress, practiced_at";
export const MAP_COLUMNS = "id, title, topic_id, nodes, links, last_score, practiced_at";

type Row = Record<string, unknown>;
/** Lo guardado que ya no cumpla la forma se muestra vacío en vez de romper la pantalla. */
export function diagramJson(r: Row): Diagram {
  const regions = regionsSchema.safeParse(r.regions);
  return { ...(r as unknown as Diagram), regions: regions.success ? regions.data : [], progress: (r.progress ?? {}) as RegionProgress };
}
export function mapJson({ nodes, links, ...r }: Row): ConceptMap {
  const graph = graphSchema.safeParse({ nodes, links });
  return { ...(r as unknown as ConceptMap), graph: graph.success ? graph.data : { nodes: [], links: [] }, last_score: r.last_score === null || r.last_score === undefined ? null : Number(r.last_score) };
}

/** Id corto para recuadros, conceptos y enlaces: solo tiene que ser único dentro de su lámina o mapa. */
export function shortId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join("");
}
