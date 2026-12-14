import { listZipNames } from "./zip";
import type { SupportedMime } from "./types";

const DOCX: SupportedMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX: SupportedMime = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

function startsWith(bytes: Uint8Array, sig: number[]): boolean {
  return bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b);
}

function isText(bytes: Uint8Array): boolean {
  let head = bytes.subarray(0, 64 * 1024);
  if (head.includes(0)) return false;
  // Si cortamos en medio de un carácter multibyte, descarta la cola incompleta (máx. 3 bytes).
  if (bytes.length > head.length) {
    let cut = head.length;
    let back = 0;
    while (cut > 0 && back < 4 && (head[cut - 1] & 0xc0) === 0x80) {
      cut--;
      back++;
    }
    if (cut > 0 && head[cut - 1] >= 0xc0) cut--;
    head = head.subarray(0, cut);
  }
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(head);
    return true;
  } catch {
    return false;
  }
}

/** Detecta el tipo por contenido (REQ-010). El nombre solo distingue .md de texto plano. */
export function sniffMime(bytes: Uint8Array, fileName?: string): SupportedMime | null {
  if (bytes.length === 0) return null;
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    const names = listZipNames(bytes, 10_000);
    if (!names) return null;
    if (names.includes("word/document.xml")) return DOCX;
    if (names.includes("ppt/presentation.xml")) return PPTX;
    return null;
  }
  if (isText(bytes)) return fileName && /\.md$/i.test(fileName) ? "text/markdown" : "text/plain";
  return null;
}
