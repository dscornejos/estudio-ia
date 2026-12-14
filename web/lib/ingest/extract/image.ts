import type { ExtractResult } from "../types";

export function extractImage(mime: "image/png" | "image/jpeg"): ExtractResult {
  return { ok: true, mime, pages: [{ page: 1, text: "", needsOcr: true }] };
}
