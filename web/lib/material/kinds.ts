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

/** Qué hacer con un archivo que no se admite, según su extensión. Con otra desconocida, qué formatos valen. */
export function howToConvert(name: string): string {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";
  if (["doc", "odt", "rtf", "pages"].includes(ext)) return "Ábrelo en tu editor y guárdalo como PDF o Word (.docx).";
  if (["ppt", "odp", "key"].includes(ext)) return "Ábrelo y guárdalo como PDF o PowerPoint (.pptx).";
  if (["xls", "xlsx", "ods", "csv", "numbers"].includes(ext)) return "Las hojas de cálculo no se admiten. Guárdala como PDF.";
  if (["zip", "rar", "7z"].includes(ext)) return "Descomprímelo y sube los archivos que tiene dentro.";
  if (["epub", "mobi", "azw3"].includes(ext)) return "Los libros electrónicos no se admiten. Conviértelo a PDF.";
  if (["mp3", "m4a", "wav", "mp4", "mov", "webm"].includes(ext)) return "Todavía no leemos audio ni video. Sube la transcripción o tus notas.";
  return "Admitimos PDF, Word (.docx), PowerPoint (.pptx), texto y fotos.";
}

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

/** Cómo va la lectura de las páginas de un archivo que son una imagen (lib/ocr). */
export type OcrState = {
  active: boolean;
  /** ia: la pidió la persona, para letra a mano. */
  engine: "local" | "ia";
  progress: number;
  error_code: string | null;
  /** En espera (cuota de IA agotada o fallo pasajero): cuándo sigue sola. */
  resume_at: string | null;
};
