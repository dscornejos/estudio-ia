import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { sniffMime } from "./sniff";
import { docxBody, makeDocx, makePdf, makePptx, MZ_EXE } from "./test-fixtures";

describe("sniffMime", () => {
  it("detecta PDF, PNG, JPEG", () => {
    expect(sniffMime(makePdf(["hola"]))).toBe("application/pdf");
    expect(sniffMime(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(sniffMime(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  });
  it("detecta DOCX y PPTX por el directorio del zip", () => {
    expect(sniffMime(makeDocx(docxBody("")))).toContain("wordprocessingml");
    expect(sniffMime(makePptx({ 1: ["x"] }))).toContain("presentationml");
    expect(sniffMime(zipSync({ "a.txt": strToU8("x") }))).toBeNull();
  });
  it("texto: md por nombre, si no plain; rechaza NUL y UTF-8 inválido", () => {
    const t = strToU8("# Título ñ\nhola");
    expect(sniffMime(t, "n.md")).toBe("text/markdown");
    expect(sniffMime(t, "n.txt")).toBe("text/plain");
    expect(sniffMime(Uint8Array.from([0x61, 0, 0x62]))).toBeNull();
    expect(sniffMime(Uint8Array.from([0xff, 0xfe, 0xfd]))).toBeNull();
  });
  it("un ejecutable renombrado a .pdf se rechaza", () => {
    expect(sniffMime(MZ_EXE, "malware.pdf")).toBeNull();
    expect(sniffMime(Uint8Array.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0]), "x.pdf")).toBeNull();
  });
});
