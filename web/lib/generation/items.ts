import "server-only";

/** Columnas públicas de un ítem. La cita incluye archivo y página para enlazar al texto. */
export const ITEM_COLUMNS =
  "id, course_id, topic_id, type, format, origin, body, source_chunk_id, source_upload_id, source_page, source_quote, source_deleted, blocked, created_at";

type ItemDb = {
  id: string;
  course_id: string;
  topic_id: string | null;
  type: string;
  format: string;
  origin: string;
  body: { front?: string; back?: string; options?: string[]; solution_steps?: string[] };
  source_chunk_id: string | null;
  source_upload_id: string | null;
  source_page: number | null;
  source_quote: string | null;
  source_deleted: boolean;
  blocked: boolean;
  created_at: string;
};

/** Forma del contrato (design_docs/api_contracts.md): campos del cuerpo al primer nivel y cita aparte. */
export function itemJson(r: ItemDb, fileNames: Map<string, string>, opts: { hideAnswer?: boolean } = {}) {
  return {
    id: r.id,
    course_id: r.course_id,
    topic_id: r.topic_id,
    type: r.type,
    format: r.format,
    origin: r.origin,
    front: r.body.front ?? "",
    back: opts.hideAnswer ? null : (r.body.back ?? ""),
    options: r.body.options ?? [],
    solution_steps: opts.hideAnswer ? [] : (r.body.solution_steps ?? []),
    // En un simulacro sin entregar la cita revelaría la respuesta: se oculta entera.
    source: opts.hideAnswer
      ? null
      : r.source_deleted
      ? { deleted: true }
      : {
          chunk_id: r.source_chunk_id,
          upload_id: r.source_upload_id,
          file_name: r.source_upload_id ? (fileNames.get(r.source_upload_id) ?? "") : "",
          page: r.source_page,
          quote: opts.hideAnswer ? null : r.source_quote,
        },
    blocked: r.blocked,
    created_at: r.created_at,
  };
}

export type { ItemDb };
