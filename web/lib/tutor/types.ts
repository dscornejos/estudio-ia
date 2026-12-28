/** Tipos del tutor (design_docs/tutor.md). Sin "server-only": los usan el worker, la API y la interfaz. */
export const TUTOR_MODES = ["explicar", "guiar", "feynman"] as const;
export type TutorMode = (typeof TUTOR_MODES)[number];

export const MAX_MESSAGE_CHARS = 2000;

/** Cita ya comprobada contra el material. Pasa a {deleted: true} si se borra el archivo (REQ-016). */
export type StoredCitation = { upload_id: string; page: number; quote: string; chunk_id: string | null } | { deleted: true };

/**
 * respondida: todo sale del material · parcial: una parte no está (ver missing) · no_esta: el
 * material no lo cubre · sin_respaldo: el modelo respondió pero ninguna cita se pudo comprobar.
 */
export type ReplyStatus = "respondida" | "parcial" | "no_esta" | "sin_respaldo";

/** cites son posiciones en citations; vacío = afirmación sin cita comprobada (la interfaz lo avisa). */
export type ReplyBlock = { text: string; cites: number[] };

export const GAP_KINDS = ["falta", "incorrecto", "impreciso"] as const;
export type GapKind = (typeof GAP_KINDS)[number];

/** Lo que se guarda en tutor_messages.reply. */
export type TutorReply = {
  status: ReplyStatus;
  blocks: ReplyBlock[];
  /** Solo en feynman: huecos de la explicación del estudiante. */
  gaps: (ReplyBlock & { kind: GapKind })[];
  /** Solo en feynman: el modelo revisó la explicación entera y no señaló ningún hueco. */
  no_gaps: boolean;
  /** Qué parte de la pregunta no está en el material; "" si está todo. */
  missing: string;
  /** Pregunta del tutor para el estudiante; "" si no hay. */
  question: string;
  followups: string[];
  card: { front: string; back: string; cite: number } | null;
  citations: StoredCitation[];
  /** Páginas parecidas donde mirar cuando no hay respuesta. */
  look_at: { upload_id: string; page: number }[];
};
