import type { ExtractResult, PageText } from "../types";

export const MIN_CHARS_FOR_TEXT = 20;

export function normalizeSpaces(s: string): string {
  return s
    .replace(/[ \t ]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function nonBlank(s: string): number {
  return s.replace(/\s/g, "").length;
}

/** Aplica la regla de cierre: todas vacías y ninguna para OCR → no_text. */
export function finish(mime: Extract<ExtractResult, { ok: true }>["mime"], pages: PageText[]): ExtractResult {
  if (pages.every((p) => !p.needsOcr && nonBlank(p.text) === 0)) return { ok: false, errorCode: "no_text" };
  return { ok: true, mime, pages };
}
