/**
 * Contrato del pipeline de ingesta (FU-03). Sin "server-only": lo usan el worker y el
 * proceso aislado de extracción, que corren fuera de Next.
 */

/** Tipos aceptados, detectados por contenido y nunca por la extensión (REQ-010). */
export const SUPPORTED_MIMES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/markdown",
  "image/png",
  "image/jpeg",
] as const;
export type SupportedMime = (typeof SUPPORTED_MIMES)[number];

/** Texto de una página (PDF), diapositiva (PPTX) o tramo (DOCX, TXT, MD, imagen). Páginas desde 1. */
export type PageText = {
  page: number;
  text: string;
  /** La página no tiene capa de texto (escaneo o imagen): queda para OCR. */
  needsOcr: boolean;
};

/** Códigos estables; se guardan en uploads.error_code y nunca llevan contenido. */
export type ExtractErrorCode =
  | "unsupported_type"
  /** .doc o .ppt de antes de 2007. */
  | "old_office"
  | "encrypted"
  | "too_many_pages"
  | "decompression_limit"
  | "too_much_text"
  | "corrupt"
  | "timeout"
  | "out_of_memory"
  | "no_text";

export type ExtractResult =
  | { ok: true; mime: SupportedMime; pages: PageText[] }
  | { ok: false; errorCode: ExtractErrorCode };

/** Límites del extractor aislado (REQ-018). */
export type ExtractLimits = {
  maxPages: number;
  timeoutMs: number;
  maxMemoryMb: number;
  /** Suma máxima de bytes descomprimidos de un DOCX/PPTX. */
  maxUncompressedBytes: number;
  /** Máximo de entradas de un zip. */
  maxZipEntries: number;
};

export const DEFAULT_EXTRACT_LIMITS: ExtractLimits = {
  maxPages: 3000,
  timeoutMs: 120_000,
  maxMemoryMb: 768,
  maxUncompressedBytes: 400 * 1024 * 1024,
  maxZipEntries: 5000,
};

/** Trozo para búsqueda y para citar: siempre con su rango de páginas. */
export type Chunk = {
  index: number;
  pageStart: number;
  pageEnd: number;
  content: string;
};

/**
 * Topes de texto extraído, en caracteres: por archivo (un libro de 3000 páginas ronda los 9 millones) y por
 * cuenta. Los archivos tienen su cuota en el almacenamiento; el texto ocupa la base, que es más pequeña.
 */
export const MAX_FILE_TEXT = 10_000_000;
export const MAX_ACCOUNT_TEXT = 40_000_000;
