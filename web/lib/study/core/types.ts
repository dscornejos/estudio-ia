/**
 * Interfaz de entrada y salida del núcleo de estudio.
 *
 * ENTRADA: texto por página. La ingesta (upload_pages / chunks) entrega una lista de SourcePage;
 * `sourceId` es opaco para el núcleo (id de upload o de chunk) y vuelve intacto en cada cita,
 * así quien persiste puede resolver source.chunk_id sin que el núcleo sepa de la base.
 */
export type MaterialKind = "notes" | "book" | "syllabus" | "past_exam";

export type SourcePage = {
  sourceId: string;
  kind: MaterialKind;
  /** Número de página física, 1-indexada. */
  page: number;
  text: string;
};

/** Tipos del contrato de ítem (design_docs/api_contracts.md). */
export type ItemType = "flashcard" | "exercise" | "mcq" | "open";

/** extraido: copiado de un ejercicio o examen del material; inspirado: creado a partir del material. */
export type ItemOrigin = "extraido" | "inspirado";

export type ItemSource = {
  source_id: string;
  page: number;
  /** Frase literal (≤ 50 palabras, REQ-032) que respalda el ítem. */
  quote: string;
  /** Si el modelo citó una página equivocada y la cita estaba en otra, la original queda aquí. */
  page_corrected_from?: number;
};

export type StudyItem = {
  type: ItemType;
  /** Formato pedagógico de la metodología, p. ej. caso_clinico, problema, completar_hueco. */
  format: string;
  origin: ItemOrigin;
  front: string;
  back: string;
  options: string[];
  solution_steps: string[];
  /** Tema corto propuesto por el modelo, ya saneado; "" o ausente si no hay. */
  topic?: string;
  /** Práctica: por qué cada opción es correcta o no, en el orden de options. */
  option_notes?: string[];
  /** Práctica: 1 fácil, 2 media, 3 difícil. */
  difficulty?: number;
  source: ItemSource;
};

export type DiscardReason =
  | "cita_demasiado_corta"
  | "cita_demasiado_larga"
  | "cita_no_encontrada"
  | "copia_textual_excesiva"
  | "opciones_invalidas";

export type DiscardedItem = { reason: DiscardReason; type: ItemType };
