import type { ExtractLimits, ExtractResult, PageText } from "../types";
import { MIN_CHARS_FOR_TEXT, nonBlank, normalizeSpaces } from "./pages";

type PdfItem = { str?: string; hasEOL?: boolean; transform?: number[]; width?: number };

const fontSize = (it: PdfItem) => (it.transform && it.transform.length >= 6 ? Math.hypot(it.transform[2], it.transform[3]) : Infinity);

/** Fuera de los bordes de la página: la persona no lo ve. */
export function isOffPage(it: PdfItem, view: number[]): boolean {
  const t = it.transform;
  if (!t || t.length < 6 || view.length < 4) return false;
  const [x0, y0, x1, y1] = view;
  const size = fontSize(it);
  // Margen igual al largo del texto: vale también para texto girado.
  const reach = Math.max(size, it.width ?? 0);
  return t[4] + reach < x0 || t[4] - reach > x1 || t[5] + reach < y0 || t[5] - reach > y1;
}

/**
 * Descarta el texto que la persona no puede ver, la forma habitual de esconder instrucciones para una IA:
 * fuera de la página o más pequeño que una milésima de su alto. Si casi todo parece microscópico, el PDF usa
 * fuentes de mapa de bits (LaTeX antiguo) que declaran un tamaño irreal: ahí el tamaño no se tiene en cuenta.
 * El texto transparente se conserva: los escaneos con OCR lo usan de forma legítima.
 */
export function visibleItems(items: PdfItem[], view: number[]): Set<PdfItem> {
  const min = view.length < 4 ? 0 : Math.abs(view[3] - view[1]) / 1000;
  const shown = items.filter((it) => it.str?.trim() && !isOffPage(it, view));
  const chars = (xs: PdfItem[]) => xs.reduce((n, it) => n + (it.str?.length ?? 0), 0);
  const readable = shown.filter((it) => fontSize(it) >= min);
  return new Set(chars(readable) * 2 >= chars(shown) ? readable : shown);
}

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
      const items = content.items as PdfItem[];
      const visible = visibleItems(items, page.view);
      for (const it of items) {
        if (typeof it.str !== "string") continue;
        if (visible.has(it)) text += it.str;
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
