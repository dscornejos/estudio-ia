import { createRequire } from "node:module";
import { dirname, join, sep } from "node:path";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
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

/** Letras que el PDF no sabe nombrar (fuentes sin tabla de caracteres): se ven bien y se copian como basura. */
export function isGarbled(text: string): boolean {
  const bad = text.match(/[\p{Co}\p{Cn}\p{Cc}\ufffd]/gu)?.filter((c) => !/\s/.test(c)).length ?? 0;
  return bad > nonBlank(text) * 0.3;
}

/** Una página con menos texto que esto puede ser un escaneo con el sello de la app que lo hizo o un número de página. */
const SPARSE_TEXT = 100;

type Matrix = [number, number, number, number, number, number];
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Las imágenes ocupan casi toda la página: es un escaneo o una foto. */
async function isPicture(page: PDFPageProxy, OPS: Record<string, number>): Promise<boolean> {
  const { fnArray, argsArray } = await page.getOperatorList();
  const [x0, y0, x1, y1] = page.view;
  const area = Math.abs((x1 - x0) * (y1 - y0));
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  const saved: Matrix[] = [];
  let covered = 0;
  for (const [i, fn] of fnArray.entries()) {
    const args = argsArray[i] as unknown[];
    if (fn === OPS.save || fn === OPS.paintFormXObjectBegin) {
      saved.push(ctm);
      if (fn === OPS.paintFormXObjectBegin && Array.isArray(args?.[0])) ctm = times(ctm, args[0] as Matrix);
    } else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) ctm = saved.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = times(ctm, args as Matrix);
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject) covered += Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]);
  }
  return covered >= area * 0.6;
}

const require = createRequire(import.meta.url);

/** Abre un PDF en Node. Quien lo abre lo cierra con doc.loadingTask.destroy(). */
export async function openPdfFile(bytes: Uint8Array): Promise<{ doc: PDFDocumentProxy; OPS: Record<string, number> }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const base = dirname(require.resolve("pdfjs-dist/package.json"));
  // isEvalSupported existe en runtime pero no en los tipos de DocumentInitParameters.
  const params = {
    data: new Uint8Array(bytes), // copia: pdf.js transfiere el buffer
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    useWorkerFetch: false,
    // Decodificadores de los escaneos comprimidos con JBIG2 y JPEG 2000.
    wasmUrl: join(base, "wasm") + sep,
    standardFontDataUrl: join(base, "standard_fonts") + sep,
    verbosity: 0,
  };
  const task = pdfjs.getDocument(params);
  try {
    return { doc: await task.promise, OPS: pdfjs.OPS as unknown as Record<string, number> };
  } catch (e) {
    await task.destroy().catch(() => undefined);
    throw e;
  }
}

export async function extractPdf(bytes: Uint8Array, limits: ExtractLimits): Promise<ExtractResult> {
  let opened: Awaited<ReturnType<typeof openPdfFile>>;
  try {
    opened = await openPdfFile(bytes);
  } catch (e) {
    return { ok: false, errorCode: mapPdfError(e) };
  }
  const { doc, OPS } = opened;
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
      const norm = normalizeSpaces(text);
      const chars = nonBlank(norm);
      if (isGarbled(norm)) pages.push({ page: n, text: "", needsOcr: true });
      else pages.push({ page: n, text: norm, needsOcr: chars < MIN_CHARS_FOR_TEXT || (chars < SPARSE_TEXT && (await isPicture(page, OPS).catch(() => false))) });
      page.cleanup();
    }
    if (pages.every((p) => !p.needsOcr && nonBlank(p.text) === 0)) return { ok: false, errorCode: "no_text" };
    return { ok: true, mime: "application/pdf", pages };
  } catch (e) {
    return { ok: false, errorCode: mapPdfError(e) === "encrypted" ? "encrypted" : "corrupt" };
  } finally {
    await doc.loadingTask.destroy().catch(() => undefined);
  }
}
