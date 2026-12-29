import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { createCanvas, type Canvas } from "@napi-rs/canvas";
import { createWorker, OEM, PSM } from "tesseract.js";
import type { PageReading } from "./types";

type Line = { text: string; confidence: number };
type Block = { paragraphs: { lines: Line[] }[] };

/** Por debajo, la línea es ruido (trazos de una figura, letra a mano). En las pruebas, un impreso da 85-95 y la letra a mano, 40-50. */
const MIN_LINE = 60;
/** Parte del texto que tiene que ser fiable para dar la página por leída. */
const MIN_SHARE = 0.6;
const MIN_CHARS = 10;
/** Tras tantas páginas seguidas sin acertar girándolas, se deja de intentar: es letra a mano, no una foto de lado. */
const MAX_FAILED_TURNS = 3;

const size = (s: string) => s.replace(/\s/g, "").length;

/** Se queda con las líneas fiables; null si no bastan para fiarse de la página. */
export function reliable(blocks: Block[]): string | null {
  const paragraphs = blocks.flatMap((b) => b.paragraphs).map((p) => p.lines);
  const good = (l: Line) => l.confidence >= MIN_LINE;
  const chars = (ls: Line[]) => ls.reduce((n, l) => n + size(l.text), 0);
  const all = paragraphs.flat();
  const kept = chars(all.filter(good));
  if (kept < MIN_CHARS && !(kept >= 3 && all.every((l) => l.confidence >= 80))) return null;
  if (kept < chars(all) * MIN_SHARE) return null;
  return paragraphs.map((ls) => ls.filter(good).map((l) => l.text.trim()).filter(Boolean).join("\n")).filter(Boolean).join("\n\n");
}

/** ¿Hay algo escrito? Mira cuántos puntos se apartan claramente del tono del papel que tienen alrededor. */
export function hasInk(canvas: Canvas): boolean {
  const k = Math.min(1, 700 / Math.max(canvas.width, canvas.height));
  const small = createCanvas(Math.max(8, Math.round(canvas.width * k)), Math.max(8, Math.round(canvas.height * k)));
  const ctx = small.getContext("2d");
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  const { data } = ctx.getImageData(0, 0, small.width, small.height);
  const light = (x: number, y: number) => {
    const i = (y * small.width + x) * 4;
    return data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
  };
  let marks = 0;
  for (let y = 4; y < small.height - 4; y++) {
    for (let x = 4; x < small.width - 4; x++) {
      const around = (light(x - 4, y) + light(x + 4, y) + light(x, y - 4) + light(x, y + 4)) / 4;
      if (around - light(x, y) > 25) marks++;
    }
  }
  return marks > small.width * small.height * 0.0005;
}

function turned(source: Canvas, degrees: number, crop = 1): Canvas {
  const [w, h] = [source.width * crop, source.height * crop];
  const side = degrees % 180 !== 0;
  const out = createCanvas(Math.round(side ? h : w), Math.round(side ? w : h));
  const ctx = out.getContext("2d");
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.drawImage(source, (source.width - w) / 2, (source.height - h) / 2, w, h, -w / 2, -h / 2, w, h);
  return out;
}

export type Reader = { read: (page: number, canvas: Canvas) => Promise<PageReading>; close: () => Promise<unknown> };

/** Tesseract con el modelo de español (lee también inglés). Todo sale de node_modules: no usa la red. */
export async function openReader(): Promise<Reader> {
  const root = dirname(createRequire(import.meta.url).resolve("@tesseract.js-data/spa/package.json"));
  const worker = await createWorker("spa", OEM.LSTM_ONLY, { langPath: join(root, "4.0.0_best_int"), cacheMethod: "none", gzip: true, errorHandler: () => undefined });
  // Umbral adaptativo (Sauvola): una foto con sombra tiene zonas donde el papel es más oscuro que la tinta de otras.
  await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, thresholding_method: "2" } as Parameters<typeof worker.setParameters>[0]);
  const recognize = async (canvas: Canvas) => {
    const { data } = await worker.recognize(await canvas.encode("png"), {}, { blocks: true, text: false });
    return reliable((data.blocks ?? []) as Block[]);
  };
  let failedTurns = 0;
  /** Un cuaderno fotografiado de lado suele estarlo entero: se empieza por el giro que funcionó. */
  let usual = 0;
  return {
    async read(page, canvas) {
      if (!hasInk(canvas)) return { page, status: "blanco" };
      const text = await recognize(usual ? turned(canvas, usual) : canvas);
      if (text !== null) return { page, status: "leida", text };
      if (failedTurns >= MAX_FAILED_TURNS) return { page, status: "ilegible" };
      for (const degrees of [90, 270, 180, 0]) {
        // El centro basta para saber si está de lado, y tarda la cuarta parte.
        if (degrees === usual || (await recognize(turned(canvas, degrees, 0.5))) === null) continue;
        const whole = await recognize(turned(canvas, degrees));
        if (whole === null) continue;
        usual = degrees;
        failedTurns = 0;
        return { page, status: "leida", text: whole };
      }
      failedTurns++;
      return { page, status: "ilegible" };
    },
    close: () => worker.terminate(),
  };
}
