export type Course = { id: string; name: string; subject_area: string | null; language: string | null; created_at: string; exam_date: string | null };
import { UPLOAD_EXTENSIONS, type OcrState, type UploadKind } from "@/lib/material/kinds";
export { KIND_LABELS, type UploadKind } from "@/lib/material/kinds";
export type UploadStatus = "pendiente" | "recibido" | "procesando" | "listo" | "error" | "cuarentena" | "bloqueado";
export type Upload = {
  id: string;
  file_name: string;
  kind: UploadKind;
  status: UploadStatus;
  error_code: string | null;
  bytes: number;
  pages: number | null;
  ocr_pages: number | null;
  text_chars: number;
  ocr?: OcrState | null;
  created_at: string;
};

export const MAX_BYTES = 50 * 1024 * 1024; // plan gratuito de Supabase; 100 MB al pasar a Pro
export const ACCEPT = [...UPLOAD_EXTENSIONS, "image/*"].join(",");

export const STATUS_LABELS: Record<UploadStatus, string> = {
  pendiente: "Esperando archivo",
  recibido: "En cola",
  procesando: "Procesando…",
  listo: "Listo",
  error: "No se pudo procesar",
  cuarentena: "Bloqueado por seguridad",
  bloqueado: "Bloqueado",
};

const ERROR_MESSAGES: Record<string, string> = {
  unsupported_type: "No reconocemos este tipo de archivo. Guárdalo como PDF, Word (.docx) o PowerPoint (.pptx) y súbelo otra vez.",
  old_office: "Es un Word o PowerPoint de antes de 2007. Ábrelo, elige «Guardar como» .docx, .pptx o PDF y sube ese archivo.",
  encrypted: "Tiene contraseña. Ábrelo con ella, elige «Imprimir» y guárdalo como PDF; esa copia ya no la pide.",
  no_text: "No encontramos nada escrito en el archivo.",
  too_many_pages: "Tiene más de 3000 páginas. Divídelo en partes y súbelas por separado.",
  decompression_limit: "El archivo está dañado o no se puede leer.",
  too_much_text: "El archivo tiene demasiado texto. Divídelo en partes y súbelas por separado.",
  text_quota: "Tu cuenta llegó al máximo de texto guardado. Borra material que ya no uses para subir más.",
  corrupt: "Está dañado o llegó incompleto. Comprueba que se abra en tu equipo; si se abre, guárdalo otra vez como PDF y sube esa copia.",
  timeout: "El archivo es demasiado complejo para procesarlo.",
  out_of_memory: "El archivo es demasiado complejo para procesarlo.",
  too_large: "Supera 50 MB. Divídelo en partes y súbelas por separado.",
  quota_exceeded: "Superas tu espacio de 1 GB.",
  size_mismatch: "El archivo no coincide con lo declarado; vuelve a subirlo.",
  duplicate: "Ya subiste este mismo archivo a tu cuenta.",
  abandonado: "El procesamiento se interrumpió varias veces. Vuelve a subir el archivo.",
  retry_exhausted: "No pudimos procesarlo tras varios intentos. Vuelve a subir el archivo.",
  missing_file: "El archivo no llegó completo. Vuelve a subirlo.",
  malware: "El archivo se bloqueó por seguridad.",
};

export function errorMessage(code: string | null): string {
  return (code && ERROR_MESSAGES[code]) || "No se pudo procesar el archivo.";
}

/** Qué pasa con las páginas que son una foto o un escaneo; null si no queda ninguna por leer. */
export function readingStatus(u: Pick<Upload, "status" | "pages" | "ocr_pages" | "ocr">): { text: string; busy: boolean; askAi: boolean } | null {
  const left = u.ocr_pages ?? 0;
  if (u.status !== "listo" || left === 0) return null;
  const pages = left === 1 ? "1 página" : `${left} páginas`;
  const o = u.ocr;
  if (o?.active) {
    if (o.resume_at) {
      const when = o.error_code === "llm_quota_day" ? "Se acabó la cuota de IA de hoy" : "Hubo un problema pasajero";
      return { text: `${when}. Seguiremos solos con ${left === 1 ? "la página que falta" : `las ${left} páginas que faltan`}.`, busy: false, askAi: false };
    }
    return { text: `Leyendo el texto de las fotos y páginas escaneadas${o.progress > 0 ? `: ${o.progress} %` : "…"}`, busy: true, askAi: false };
  }
  if (o?.error_code === "text_quota" || o?.error_code === "too_much_text") return { text: ERROR_MESSAGES[o.error_code], busy: false, askAi: false };
  if (o?.engine === "ia" && !o.error_code) return { text: `Ni con IA pudimos leer ${pages}. Prueba con una foto más nítida, de cerca y con buena luz.`, busy: false, askAi: false };
  if (o?.engine === "ia") return { text: `La IA no pudo terminar: ${left === 1 ? "queda" : "quedan"} ${pages} por leer.`, busy: false, askAi: true };
  return { text: `No pudimos leer ${pages}, quizá porque ${left === 1 ? "está escrita" : "están escritas"} a mano.`, busy: false, askAi: true };
}

export function isActive(s: UploadStatus): boolean {
  return s === "pendiente" || s === "recibido" || s === "procesando";
}

/** Un decimal, y ninguno si es exacto: "1 GB", "2.5 MB". */
const one = (n: number) => n.toFixed(1).replace(/\.0$/, "");

export function formatBytes(b: number): string {
  if (b >= 1024 ** 3) return `${one(b / 1024 ** 3)} GB`;
  if (b >= 1024 ** 2) return `${one(b / 1024 ** 2)} MB`;
  if (b <= 0) return "0 KB";
  return `${Math.max(1, Math.round(b / 1024))} KB`;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Llama a la API; lanza ApiError con `detail ?? title` si la respuesta no es 2xx. */
export async function api<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: "same-origin",
      ...init,
      headers: init?.body ? { "content-type": "application/json", ...init.headers } : init?.headers,
    });
  } catch {
    throw new ApiError("No pudimos conectar. Revisa tu conexión e inténtalo de nuevo.", 0);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const p = (body ?? {}) as { detail?: string; title?: string };
    throw new ApiError(p.detail ?? p.title ?? "Algo salió mal. Inténtalo de nuevo.", res.status);
  }
  return body as T;
}

/**
 * Avisa que la subida terminó. Si se corta la conexión justo aquí, el archivo ya está arriba: se reintenta
 * en vez de darlo por perdido, y un 409 significa que el aviso anterior sí había llegado.
 */
export async function completeUpload(id: string, waits = [1000, 3000]): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      await api(`/api/uploads/${id}/complete`, { method: "POST" });
      return;
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 409 && i > 0) return;
      if ((status !== 0 && status < 500) || i >= waits.length) throw e;
      await new Promise((r) => setTimeout(r, waits[i]));
    }
  }
}
