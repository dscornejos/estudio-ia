import { describe, expect, it } from "vitest";
import { howToConvert } from "@/lib/material/kinds";
import { readingStatus } from "./api";

const ocr = { active: false, engine: "local" as const, progress: 0, error_code: null, resume_at: null };
const of = (o: object | null, ocr_pages = 3) => readingStatus({ status: "listo", pages: 5, ocr_pages, ocr: o && { ...ocr, ...o } });

describe("readingStatus", () => {
  it("no dice nada si no queda nada por leer", () => {
    expect(of(null, 0)).toBeNull();
    expect(readingStatus({ status: "procesando", pages: null, ocr_pages: 2, ocr: null })).toBeNull();
  });
  it("leyendo, en pausa y sin entender", () => {
    expect(of({ active: true, progress: 40 })).toMatchObject({ busy: true, askAi: false, text: expect.stringContaining("40 %") });
    expect(of({ active: true, engine: "ia", resume_at: "2026-12-30T08:00:00Z", error_code: "llm_quota_day" })).toMatchObject({ busy: false, text: expect.stringContaining("cuota de IA de hoy") });
    expect(of({})).toMatchObject({ askAi: true, text: expect.stringContaining("3 páginas") });
    expect(of({}, 1)).toMatchObject({ text: expect.stringContaining("está escrita a mano") });
  });
  it("si la IA tampoco pudo, no vuelve a ofrecerla", () => {
    expect(of({ engine: "ia" })).toMatchObject({ askAi: false, text: expect.stringContaining("Ni con IA") });
    expect(of({ engine: "ia", error_code: "llm_unavailable" })).toMatchObject({ askAi: true });
  });
});

it("howToConvert dice qué hacer según el archivo", () => {
  expect(howToConvert("clase.DOC")).toContain(".docx");
  expect(howToConvert("clase.key")).toContain(".pptx");
  expect(howToConvert("raro")).toContain("Admitimos PDF");
});
