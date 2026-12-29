/**
 * Proceso hijo de lectura de imágenes: dibuja cada página y la lee, o la devuelve como JPEG para el modelo con
 * visión. Aislado como la extracción (lib/ingest/sandbox.ts): abre archivos de terceros con código nativo.
 * Nunca escribe contenido en stdout/stderr.
 */
import { readFile } from "node:fs/promises";
import { sniffMime } from "../ingest/sniff";
import { openPictures } from "./pictures";
import { openReader, type Reader } from "./tesseract";
import type { ChildPage, ChildRequest } from "./types";

const JPEG_SIDE = 1700;

async function run({ filePath, pages, mode }: ChildRequest, send: (p: ChildPage) => void) {
  const bytes = new Uint8Array(await readFile(filePath));
  const mime = sniffMime(bytes);
  if (!mime) throw new Error("tipo");
  const pictures = await openPictures(bytes, mime);
  // Se abre antes de empezar: si el lector no arranca, la culpa no es de las páginas.
  const reader: Reader | null = mode === "texto" ? await openReader().catch(() => null) : null;
  if (mode === "texto" && !reader) return void process.send?.("sin_lector");
  for (const page of pages) {
    try {
      const canvas = await pictures.page(page);
      if (!canvas) send({ page, status: "blanco" });
      else if (reader) send(await reader.read(page, canvas));
      else {
        const { createCanvas } = await import("@napi-rs/canvas");
        const k = Math.min(1, JPEG_SIDE / Math.max(canvas.width, canvas.height));
        const small = createCanvas(Math.round(canvas.width * k), Math.round(canvas.height * k));
        small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
        send({ page, status: "imagen", jpeg: (await small.encode("jpeg", 80)).toString("base64") });
      }
    } catch {
      send({ page, status: "ilegible" });
    }
  }
}

process.once("message", async (msg: ChildRequest) => {
  try {
    await run(msg, (p) => process.send?.(p));
    process.send?.("fin", () => process.exit(0));
  } catch {
    process.exit(1);
  }
});
