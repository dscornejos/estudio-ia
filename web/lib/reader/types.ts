/** Subrayados del lector (design_docs/lector.md). Los usan la API y la interfaz. */
export const HIGHLIGHT_KINDS = ["importante", "dato", "duda"] as const;
export type HighlightKind = (typeof HIGHLIGHT_KINDS)[number];

export const KIND_LABEL: Record<HighlightKind, string> = { importante: "Importante", dato: "Para memorizar", duda: "No lo entiendo" };

/** Topes de la migración 20261229120000_lector.sql, en caracteres Unicode. */
export const MAX_HIGHLIGHT = 1500;
export const MAX_NOTE = 2000;
export const MAX_CARD_SIDE = 1600;

/** start_at y end_at cuentan caracteres Unicode sobre el texto de la página (ver anchor.ts). */
export type Highlight = {
  id: string;
  page: number;
  start_at: number;
  end_at: number;
  kind: HighlightKind;
  quote: string;
  note: string;
  card_item_id: string | null;
};
export const HIGHLIGHT_COLUMNS = "id, page, start_at, end_at, kind, quote, note, card_item_id";
