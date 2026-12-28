import type { MaterialKind as CoreKind } from "@/lib/study/core";

/**
 * Tipos de material: vocabulario canónico (spec REQ-012 y columna uploads.kind). La UI muestra solo
 * etiquetas y el núcleo de IA recibe su propio vocabulario con toCoreKind. Sin "server-only": lo
 * usan también componentes cliente.
 */
export const UPLOAD_KINDS = ["apuntes", "libro", "silabo", "examen", "otro"] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

export const KIND_LABELS: Record<UploadKind, string> = {
  apuntes: "Apuntes propios",
  libro: "Libro o material publicado",
  silabo: "Sílabo",
  examen: "Examen pasado",
  otro: "Otro",
};

/** Extensiones admitidas. Es un filtro previo para no subir en vano; el tipo real lo decide el contenido. */
export const UPLOAD_EXTENSIONS = [".pdf", ".docx", ".pptx", ".txt", ".md", ".png", ".jpg", ".jpeg"] as const;
export const hasUploadExtension = (name: string) => UPLOAD_EXTENSIONS.some((e) => name.toLowerCase().endsWith(e));

/** Libros y exámenes exigen la declaración de acceso legítimo (REQ-030). */
export const KINDS_REQUIRING_RIGHTS: readonly UploadKind[] = ["libro", "examen"];

const TO_CORE: Record<UploadKind, CoreKind> = {
  apuntes: "notes",
  libro: "book",
  silabo: "syllabus",
  examen: "past_exam",
  otro: "notes",
};

/** Vocabulario del núcleo de IA (web/lib/study/core) a partir de uploads.kind. */
export function toCoreKind(kind: UploadKind): CoreKind {
  return TO_CORE[kind];
}
