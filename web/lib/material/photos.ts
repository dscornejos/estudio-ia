/** Prepara fotos de apuntes en el navegador: las abre (también HEIC), las endereza y las reduce a JPEG. Solo cliente. */

/** Suficiente para leer letra pequeña; una foto de 12 MP pasa de 4 MB a menos de 1. */
const MAX_SIDE = 2400;
const HEIC_TIMEOUT_MS = 60_000;

const IMAGE = /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp)$/i;
const isHeic = (f: File) => /\.hei[cf]$/i.test(f.name) || /^image\/hei[cf]/.test(f.type);
export const isPhoto = (f: File) => f.type.startsWith("image/") || IMAGE.test(f.name);

/** Chrome y Firefox no abren HEIC: se decodifica aparte, sin bloquear la página. */
async function openHeic(file: File): Promise<ImageBitmap> {
  const worker = new Worker("/heif-worker.js");
  try {
    const buffer = await file.arrayBuffer();
    const got = await new Promise<{ width: number; height: number; pixels: ArrayBuffer } | null>((ok) => {
      const timer = setTimeout(() => ok(null), HEIC_TIMEOUT_MS);
      worker.onmessage = (e) => (clearTimeout(timer), ok(e.data));
      worker.onerror = () => (clearTimeout(timer), ok(null));
      worker.postMessage(buffer, [buffer]);
    });
    if (!got) throw new Error("heic");
    return await createImageBitmap(new ImageData(new Uint8ClampedArray(got.pixels), got.width, got.height));
  } finally {
    worker.terminate();
  }
}

/** Al volver a dibujarla se aplica el giro de la cámara y se pierden los datos ocultos, como el lugar de la foto. */
export async function photoToJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch((e: unknown) => {
    if (isHeic(file)) return openHeic(file);
    throw e;
  });
  const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("jpeg"))), "image/jpeg", 0.85));
}
