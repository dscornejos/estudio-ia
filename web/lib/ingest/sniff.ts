import { decodeText } from "./decode";
import { listZipNames } from "./zip";
import type { ExtractErrorCode, SupportedMime } from "./types";

const DOCX: SupportedMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX: SupportedMime = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

function startsWith(bytes: Uint8Array, sig: number[]): boolean {
  return bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b);
}

const has = (bytes: Uint8Array, text: string, end: number) => Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(end, bytes.length)).includes(text);

/** Detecta el tipo por contenido (REQ-010). El nombre solo distingue .md de texto plano. */
export function sniffMime(bytes: Uint8Array, fileName?: string): SupportedMime | null {
  if (bytes.length === 0) return null;
  // Los lectores de PDF admiten bytes sueltos antes de la cabecera; algunos escáneres y correos los agregan.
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
  if (has(bytes, "%PDF-", 1024) && has(bytes.subarray(-2048), "%%EOF", 2048)) return "application/pdf";
  // RTF es texto por dentro, pero lleno de códigos: se leería como basura.
  if (has(bytes, "{\\rtf", 16)) return null;
  if (decodeText(bytes.subarray(0, 64 * 1024), bytes.length > 64 * 1024) !== null) return fileName && /\.md$/i.test(fileName) ? "text/markdown" : "text/plain";
  return null;
}

/** Por qué no se admite un archivo, para poder decir cómo arreglarlo. */
export function whyUnsupported(bytes: Uint8Array): ExtractErrorCode {
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    // El mismo contenedor sirve para un DOCX con contraseña y para los .doc y .ppt de antes de 2007.
    const all = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
    return all.includes(Buffer.from("EncryptedPackage", "utf16le")) ? "encrypted" : "old_office";
  }
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) && !listZipNames(bytes, 1)) return "corrupt";
  return "unsupported_type";
}
