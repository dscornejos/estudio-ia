/**
 * Proceso hijo de extracción. Recibe {filePath, limits, fileName} por IPC, hace sniff + extract
 * y devuelve un ExtractResult. Nunca escribe contenido en stdout/stderr.
 */
import { readFile } from "node:fs/promises";
import { extract } from "./extract/index";
import { sniffMime, whyUnsupported } from "./sniff";
import type { ExtractLimits, ExtractResult } from "./types";

async function run(filePath: string, fileName: string | undefined, limits: ExtractLimits): Promise<ExtractResult> {
  try {
    const bytes = new Uint8Array(await readFile(filePath));
    const mime = sniffMime(bytes, fileName);
    if (!mime) return { ok: false, errorCode: whyUnsupported(bytes) };
    return await extract(bytes, mime, limits);
  } catch {
    return { ok: false, errorCode: "corrupt" };
  }
}

process.once("message", async (msg: { filePath: string; fileName?: string; limits: ExtractLimits }) => {
  const result = await run(msg.filePath, msg.fileName, msg.limits);
  process.send?.(result, () => process.exit(0));
});
