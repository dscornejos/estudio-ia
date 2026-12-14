import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { DEFAULT_EXTRACT_LIMITS, type ExtractLimits } from "../types";
import { docxBody, makeDocx, makePdf, makePptx } from "../test-fixtures";
import { extract } from "./index";
import { mapPdfError } from "./pdf";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document" as const;
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation" as const;
const L: ExtractLimits = { ...DEFAULT_EXTRACT_LIMITS };

describe("pdf", () => {
  it("extrae texto por página y marca needsOcr", async () => {
    const r = await extract(
      makePdf(["Primera pagina con bastante texto util", "Segunda pagina tambien con texto suficiente", ""]),
      "application/pdf",
      L,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pages.map((p) => p.page)).toEqual([1, 2, 3]);
    expect(r.pages[0].text).toContain("Primera pagina");
    expect(r.pages[1].needsOcr).toBe(false);
    expect(r.pages[2]).toEqual({ page: 3, text: "", needsOcr: true });
  });
  it("too_many_pages", async () => {
    const r = await extract(makePdf(["a".repeat(30), "b".repeat(30), "c".repeat(30)]), "application/pdf", { ...L, maxPages: 2 });
    expect(r).toEqual({ ok: false, errorCode: "too_many_pages" });
  });
  it("corrupt", async () => {
    const r = await extract(strToU8("%PDF-1.4\nbasura"), "application/pdf", L);
    expect(r).toEqual({ ok: false, errorCode: "corrupt" });
  });
  it("mapea PasswordException a encrypted", () => {
    expect(mapPdfError({ name: "PasswordException" })).toBe("encrypted");
    expect(mapPdfError(new Error("x"))).toBe("corrupt");
  });
});

describe("docx", () => {
  it("párrafos, tabs, entidades y saltos de página", async () => {
    const xml = docxBody(
      `<w:p><w:r><w:t>Hola &amp; adi&#243;s</w:t></w:r><w:r><w:tab/><w:t xml:space="preserve">x</w:t></w:r></w:p>` +
        `<w:p><w:r><w:br w:type="page"/></w:r><w:r><w:t>Segunda</w:t></w:r></w:p>`,
    );
    const r = await extract(makeDocx(xml), DOCX, L);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pages).toHaveLength(2);
    expect(r.pages[0].text).toBe("Hola & adiós x");
    expect(r.pages[1].text).toBe("Segunda");
  });
  it("DOCTYPE/ENTITY → corrupt", async () => {
    const xml = `<?xml version="1.0"?><!DOCTYPE d [<!ENTITY x SYSTEM "file:///etc/passwd">]>` + docxBody("<w:p><w:r><w:t>&x;</w:t></w:r></w:p>");
    expect(await extract(makeDocx(xml), DOCX, L)).toEqual({ ok: false, errorCode: "corrupt" });
  });
  it("bomba zip → decompression_limit sin inflar", async () => {
    const bomb = zipSync({ "word/document.xml": new Uint8Array(8 * 1024 * 1024) });
    expect(bomb.length).toBeLessThan(100_000);
    const r = await extract(bomb, DOCX, { ...L, maxUncompressedBytes: 1024 * 1024 });
    expect(r).toEqual({ ok: false, errorCode: "decompression_limit" });
  });
  it("demasiadas entradas → decompression_limit", async () => {
    const files: Record<string, Uint8Array> = { "word/document.xml": strToU8(docxBody("")) };
    for (let i = 0; i < 20; i++) files[`f${i}`] = strToU8("x");
    expect(await extract(zipSync(files), DOCX, { ...L, maxZipEntries: 5 })).toEqual({ ok: false, errorCode: "decompression_limit" });
  });
  it("sin texto → no_text; demasiadas páginas", async () => {
    expect(await extract(makeDocx(docxBody("<w:p/>")), DOCX, L)).toEqual({ ok: false, errorCode: "no_text" });
    const xml = docxBody(`<w:p><w:r><w:t>a</w:t><w:lastRenderedPageBreak/><w:t>b</w:t><w:lastRenderedPageBreak/><w:t>c</w:t></w:r></w:p>`);
    expect(await extract(makeDocx(xml), DOCX, { ...L, maxPages: 2 })).toEqual({ ok: false, errorCode: "too_many_pages" });
  });
});

describe("pptx", () => {
  it("ordena diapositivas por número", async () => {
    const r = await extract(makePptx({ 10: ["Diez"], 2: ["Dos", "b"], 1: ["Uno"] }), PPTX, L);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pages.map((p) => p.text)).toEqual(["Uno", "Dos\nb", "Diez"]);
  });
  it("DOCTYPE → corrupt", async () => {
    const z = zipSync({
      "ppt/presentation.xml": strToU8("<p/>"),
      "ppt/slides/slide1.xml": strToU8('<!DOCTYPE x [<!ENTITY e "y">]><a:p><a:t>&e;</a:t></a:p>'),
    });
    expect(await extract(z, PPTX, L)).toEqual({ ok: false, errorCode: "corrupt" });
  });
});

describe("texto e imagen", () => {
  it("form feed separa páginas", async () => {
    const r = await extract(strToU8("uno\fdos\ftres"), "text/plain", L);
    expect(r.ok && r.pages.map((p) => p.text)).toEqual(["uno", "dos", "tres"]);
  });
  it("tramos de ~3000 caracteres", async () => {
    const r = await extract(strToU8("palabra ".repeat(1000)), "text/markdown", L);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.pages.length).toBeGreaterThan(2);
      expect(r.pages.every((p) => p.text.length <= 3000 && !p.needsOcr)).toBe(true);
    }
  });
  it("vacío → no_text; imagen → needsOcr", async () => {
    expect(await extract(strToU8("  \n "), "text/plain", L)).toEqual({ ok: false, errorCode: "no_text" });
    const r = await extract(Uint8Array.from([0xff, 0xd8, 0xff]), "image/jpeg", L);
    expect(r).toEqual({ ok: true, mime: "image/jpeg", pages: [{ page: 1, text: "", needsOcr: true }] });
  });
});
