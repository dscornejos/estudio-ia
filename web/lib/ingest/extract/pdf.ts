import type { ExtractLimits, ExtractResult, PageText } from "../types";
import { MIN_CHARS_FOR_TEXT, nonBlank, normalizeSpaces } from "./pages";

type PdfItem = { str?: string; hasEOL?: boolean };

export function mapPdfError(e: unknown): "encrypted" | "corrupt" {
  const name = (e as { name?: string } | null)?.name;
  return name === "PasswordException" ? "encrypted" : "corrupt";
}

export async function extractPdf(bytes: Uint8Array, limits: ExtractLimits): Promise<ExtractResult> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // isEvalSupported existe en runtime pero no en los tipos de DocumentInitParameters.
  const params = {
    data: new Uint8Array(bytes), // copia: pdf.js transfiere el buffer
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    useWorkerFetch: false,
    verbosity: 0,
  };
  const task = pdfjs.getDocument(params);
  let doc: Awaited<typeof task.promise>;
  try {
    doc = await task.promise;
  } catch (e) {
    await task.destroy().catch(() => undefined);
    return { ok: false, errorCode: mapPdfError(e) };
  }
  try {
    if (doc.numPages > limits.maxPages) return { ok: false, errorCode: "too_many_pages" };
    const pages: PageText[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      let text = "";
      for (const it of content.items as PdfItem[]) {
        if (typeof it.str !== "string") continue;
        text += it.str;
        text += it.hasEOL ? "\n" : " ";
      }
      page.cleanup();
      const norm = normalizeSpaces(text);
      pages.push({ page: n, text: norm, needsOcr: nonBlank(norm) < MIN_CHARS_FOR_TEXT });
    }
    if (pages.every((p) => !p.needsOcr && nonBlank(p.text) === 0)) return { ok: false, errorCode: "no_text" };
    return { ok: true, mime: "application/pdf", pages };
  } catch (e) {
    return { ok: false, errorCode: mapPdfError(e) === "encrypted" ? "encrypted" : "corrupt" };
  } finally {
    await task.destroy().catch(() => undefined);
  }
}
