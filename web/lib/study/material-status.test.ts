import { describe, expect, it } from "vitest";
import { hasText } from "./material-status";

describe("hasText", () => {
  it("un escaneo entero por leer no sirve todavía, aunque traiga un sello", () => {
    expect(hasText({ text_chars: 40, pages: 4, ocr_pages: 4 })).toBe(false);
    expect(hasText({ text_chars: 0, pages: 1, ocr_pages: 1 })).toBe(false);
  });
  it("sirve con alguna página leída o con texto propio", () => {
    expect(hasText({ text_chars: 900, pages: 4, ocr_pages: 3 })).toBe(true);
    expect(hasText({ text_chars: 900, pages: 4, ocr_pages: 0 })).toBe(true);
    expect(hasText({ text_chars: 900, pages: null, ocr_pages: null })).toBe(true);
  });
});
