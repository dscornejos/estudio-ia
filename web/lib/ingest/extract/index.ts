import type { ExtractLimits, ExtractResult, SupportedMime } from "../types";
import { extractDocx } from "./docx";
import { extractImage } from "./image";
import { extractPdf } from "./pdf";
import { extractPptx } from "./pptx";
import { extractText } from "./text";

/** Extrae texto por página. Nunca incluye contenido en errores. Debe correr dentro del sandbox. */
export async function extract(bytes: Uint8Array, mime: SupportedMime, limits: ExtractLimits): Promise<ExtractResult> {
  try {
    switch (mime) {
      case "application/pdf":
        return await extractPdf(bytes, limits);
      case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        return extractDocx(bytes, limits);
      case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
        return extractPptx(bytes, limits);
      case "text/plain":
      case "text/markdown":
        return extractText(bytes, mime);
      case "image/png":
      case "image/jpeg":
        return extractImage(mime);
    }
  } catch {
    return { ok: false, errorCode: "corrupt" };
  }
}
