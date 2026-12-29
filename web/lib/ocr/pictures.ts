import { createCanvas, loadImage, type Canvas } from "@napi-rs/canvas";
import { openPdfFile } from "../ingest/extract/pdf";
import { readDocument, readSlides, splitPages } from "../ingest/extract/office";
import { DEFAULT_EXTRACT_LIMITS as LIMITS, type SupportedMime } from "../ingest/types";
import { readZip } from "../ingest/zip";

/** Lado largo de la página dibujada: unos 200 ppp en una A4, lo que el lector necesita para letra de 10 puntos. */
const TARGET_SIDE = 2300;
/** Iconos y adornos: no se leen. */
const MIN_SIDE = 120;
const MAX_PER_PAGE = 6;

export type Pictures = { page: (n: number) => Promise<Canvas | null>; close: () => Promise<void> };

function blank(width: number, height: number): Canvas {
  const canvas = createCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Abre una o varias imágenes y las pone una debajo de otra. loadImage ya aplica el giro de la cámara. */
async function stack(files: Uint8Array[]): Promise<Canvas | null> {
  const images = [];
  for (const f of files.slice(0, MAX_PER_PAGE)) {
    const image = await loadImage(Buffer.from(f)).catch(() => null);
    if (image && Math.min(image.width, image.height) >= MIN_SIDE) images.push(image);
  }
  if (images.length === 0) return null;
  const sizes = images.map((i) => {
    const k = Math.min(1, TARGET_SIDE / Math.max(i.width, i.height));
    return { w: Math.round(i.width * k), h: Math.round(i.height * k) };
  });
  const canvas = blank(Math.max(...sizes.map((s) => s.w)), sizes.reduce((n, s) => n + s.h + 20, -20));
  const ctx = canvas.getContext("2d");
  let y = 0;
  images.forEach((image, i) => {
    ctx.drawImage(image, 0, y, sizes[i].w, sizes[i].h);
    y += sizes[i].h + 20;
  });
  return canvas;
}

/** Páginas de un archivo ya aceptado por la ingesta, como imágenes. Corre dentro del proceso aislado. */
export async function openPictures(bytes: Uint8Array, mime: SupportedMime): Promise<Pictures> {
  if (mime === "application/pdf") {
    const { doc } = await openPdfFile(bytes);
    return {
      async page(n) {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: TARGET_SIDE / Math.max(base.width, base.height) });
        const canvas = blank(viewport.width, viewport.height);
        await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
        page.cleanup();
        return canvas;
      },
      close: () => doc.loadingTask.destroy(),
    };
  }
  const close = async () => undefined;
  if (mime === "image/png" || mime === "image/jpeg") return { page: () => stack([bytes]), close };

  let byPage: string[][] = [];
  if (mime.includes("presentationml")) {
    const deck = readSlides(bytes, LIMITS);
    if (deck.ok) byPage = deck.slides.map((s) => s.images);
  } else if (mime.includes("wordprocessingml")) {
    const doc = readDocument(bytes, LIMITS);
    if (doc.ok) byPage = splitPages(doc.xml).map(doc.images);
  }
  return {
    async page(n) {
      const names = byPage[n - 1] ?? [];
      const zip = readZip(bytes, (name) => names.includes(name), LIMITS);
      return zip.ok ? stack(names.flatMap((name) => zip.files[name] ?? [])) : null;
    },
    close,
  };
}
