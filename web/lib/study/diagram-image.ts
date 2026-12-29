/** Prepara la imagen de una lámina en el navegador: abre el origen, recorta y reduce a JPEG. Solo cliente. */
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { MAX_DIAGRAM_BYTES } from "./boards";
import type { Box, TextPiece } from "./occlusion";

const MAX_SIDE = 1800;
/** Safari de iPhone no dibuja lienzos de más de 16 millones de píxeles. */
const MAX_AREA = 16_000_000;
const FULL: Box = { x: 0, y: 0, w: 1, h: 1 };

export type Picture = {
  /** Para verla mientras se recorta. */
  url: string;
  width: number;
  height: number;
  /** Texto con su sitio, si el origen lo tiene. */
  pieces: TextPiece[];
  render: (crop: Box | null) => Promise<Blob>;
};

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador no pudo preparar la imagen.");
  // El JPEG no tiene transparencia: sin fondo, un PNG transparente saldría negro.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

const blobOf = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Este navegador no pudo preparar la imagen."))), "image/jpeg", quality));

/** Dibuja la parte elegida de source, reducida, y baja la calidad hasta que quepa. */
async function toJpeg(source: CanvasImageSource, width: number, height: number, crop: Box): Promise<Blob> {
  const [w, h] = [crop.w * width, crop.h * height];
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const { canvas, ctx } = canvasOf(w * k, h * k);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, crop.x * width, crop.y * height, w, h, 0, 0, canvas.width, canvas.height);
  for (const q of [0.88, 0.75, 0.6]) {
    const blob = await blobOf(canvas, q);
    if (blob.size <= MAX_DIAGRAM_BYTES) return blob;
  }
  throw new Error("La imagen es demasiado grande. Recorta la parte que quieras estudiar.");
}

/** Foto o imagen. El navegador ya aplica el giro de la cámara y, al volver a dibujarla, se pierde el lugar de la foto. */
export async function pictureFromBlob(blob: Blob): Promise<Picture> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new Error("No pudimos leer esa imagen. Prueba con una en JPG o PNG.");
  }
  const { width, height } = bitmap;
  const k = Math.min(1, 4000 / Math.max(width, height), Math.sqrt(MAX_AREA / (width * height)));
  const { canvas, ctx } = canvasOf(width * k, height * k);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const preview = await toJpeg(canvas, canvas.width, canvas.height, FULL);
  return { url: URL.createObjectURL(preview), width: canvas.width, height: canvas.height, pieces: [], render: (crop) => toJpeg(canvas, canvas.width, canvas.height, crop ?? FULL) };
}

async function drawPage(page: PDFPageProxy, scale: number) {
  const viewport = page.getViewport({ scale });
  const { canvas } = canvasOf(viewport.width, viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

/** Texto de la página con su recuadro; el texto girado se deja fuera. */
async function pagePieces(page: PDFPageProxy): Promise<TextPiece[]> {
  const v = page.getViewport({ scale: 1 });
  const [a, b, c, d, e, f] = v.transform as number[];
  const { items } = await page.getTextContent();
  return items.flatMap((it) => {
    if (!("str" in it) || !it.str.trim()) return [];
    const [ia, ib, ic, id, ie, iF] = it.transform as number[];
    const [ux, uy] = [a * ia + c * ib, b * ia + d * ib];
    if (Math.abs(uy) > Math.abs(ux) * 0.05 || ux <= 0) return [];
    const size = Math.hypot(a * ic + c * id, b * ic + d * id);
    const [x, y] = [a * ie + c * iF + e, b * ie + d * iF + f];
    // El texto se apoya en su línea base: baja un poco para cubrir la «g» o la «p».
    return [{ text: it.str, x: x / v.width, y: (y - size * 0.8) / v.height, w: it.width / v.width, h: size / v.height }];
  });
}

export async function pictureFromPdf(doc: PDFDocumentProxy, n: number): Promise<Picture> {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const fit = (scale: number) => Math.min(scale, Math.sqrt(MAX_AREA / (base.width * base.height)));
  const canvas = await drawPage(page, fit(1400 / Math.max(base.width, base.height)));
  const pieces = await pagePieces(page).catch(() => []);
  const preview = await blobOf(canvas, 0.85);
  return {
    url: URL.createObjectURL(preview),
    width: canvas.width,
    height: canvas.height,
    pieces,
    // Un recorte pequeño se vuelve a dibujar más grande, para que las letras se lean.
    render: async (crop) => {
      const c = crop ?? FULL;
      const scale = fit(Math.min(6, MAX_SIDE / Math.max(base.width * c.w, base.height * c.h)));
      const big = await drawPage(page, scale);
      return toJpeg(big, big.width, big.height, c);
    },
  };
}
