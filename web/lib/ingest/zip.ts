import { unzipSync } from "fflate";
import type { ExtractErrorCode, ExtractLimits } from "./types";

export type ZipRead =
  | { ok: true; files: Record<string, Uint8Array> }
  | { ok: false; errorCode: ExtractErrorCode };

/**
 * Lee solo las entradas pedidas de un zip. El filtro de fflate corre ANTES de inflar:
 * ahí se comprueban número de entradas y tamaño declarado (originalSize), y solo se
 * descomprimen las entradas que `wanted` acepta. Nunca se registra contenido.
 */
export function readZip(
  bytes: Uint8Array,
  wanted: (name: string) => boolean,
  limits: Pick<ExtractLimits, "maxUncompressedBytes" | "maxZipEntries">,
): ZipRead {
  let entries = 0;
  let declared = 0;
  let violation = false;
  const filter = (f: { name: string; originalSize: number }): boolean => {
    entries += 1;
    declared += f.originalSize;
    if (entries > limits.maxZipEntries || declared > limits.maxUncompressedBytes) {
      violation = true;
      return false;
    }
    return !violation && wanted(f.name);
  };
  try {
    const files = unzipSync(bytes, { filter });
    if (violation) return { ok: false, errorCode: "decompression_limit" };
    return { ok: true, files };
  } catch {
    return { ok: false, errorCode: violation ? "decompression_limit" : "corrupt" };
  }
}

/** Lista los nombres del directorio central sin inflar nada. null si no es un zip legible. */
export function listZipNames(bytes: Uint8Array, maxEntries: number): string[] | null {
  const names: string[] = [];
  try {
    unzipSync(bytes, {
      filter: (f) => {
        if (names.length < maxEntries) names.push(f.name);
        return false;
      },
    });
    return names;
  } catch {
    return null;
  }
}
