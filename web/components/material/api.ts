export type Course = { id: string; name: string; subject_area: string | null; language: string | null; created_at: string; exam_date: string | null };
import { UPLOAD_EXTENSIONS, type UploadKind } from "@/lib/material/kinds";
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
  created_at: string;
};

export const MAX_BYTES = 50 * 1024 * 1024; // plan gratuito de Supabase; 100 MB al pasar a Pro
export const ACCEPT = UPLOAD_EXTENSIONS.join(",");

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
  unsupported_type: "Tipo de archivo no admitido. Sube PDF, DOCX, PPTX, TXT, MD, PNG o JPG.",
  encrypted: "El PDF tiene contraseña. Quítasela y vuelve a subirlo.",
  no_text: "No encontramos texto en el archivo.",
  too_many_pages: "El archivo tiene demasiadas páginas.",
  decompression_limit: "El archivo está dañado o no se puede leer.",
  too_much_text: "El archivo tiene demasiado texto. Divídelo en partes y súbelas por separado.",
  text_quota: "Tu cuenta llegó al máximo de texto guardado. Borra material que ya no uses para subir más.",
  corrupt: "El archivo está dañado o no se puede leer.",
  timeout: "El archivo es demasiado complejo para procesarlo.",
  out_of_memory: "El archivo es demasiado complejo para procesarlo.",
  too_large: "El archivo supera 50 MB.",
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
