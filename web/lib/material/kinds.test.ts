import { describe, expect, it } from "vitest";
import { KIND_LABELS, toCoreKind, UPLOAD_KINDS } from "./kinds";

describe("kinds", () => {
  it("cada tipo tiene etiqueta y mapeo al núcleo de IA", () => {
    for (const k of UPLOAD_KINDS) {
      expect(KIND_LABELS[k]).toBeTruthy();
      expect(["notes", "book", "syllabus", "past_exam"]).toContain(toCoreKind(k));
    }
    expect(toCoreKind("examen")).toBe("past_exam");
  });
});
