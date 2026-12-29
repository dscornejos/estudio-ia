import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { photosToPdf } from "../../material/photo-pdf";
import { sniffMime, whyUnsupported } from "../sniff";
import { docxBody, makeDocx, makePdf } from "../test-fixtures";
import { DEFAULT_EXTRACT_LIMITS as L } from "../types";
import { extract } from "./index";
import { equationsToText } from "./omml";
import { isGarbled } from "./pdf";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document" as const;
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation" as const;
const joined = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]));

/** JPEG con sus medidas en la cabecera; pdf.js no llega a decodificarlo al sacar el texto. */
const jpeg = (w: number, h: number) => Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);

describe("texto de otras épocas y programas", () => {
  it("lee Windows-1252 y UTF-16", async () => {
    const latin = Uint8Array.from([...Buffer.from("El corazón y la división celular", "latin1")]);
    expect(sniffMime(latin, "a.txt")).toBe("text/plain");
    const one = await extract(latin, "text/plain", L);
    expect(one.ok && one.pages[0].text).toBe("El corazón y la división celular");
    const wide = joined(Uint8Array.from([0xff, 0xfe]), Buffer.from("Presión arterial", "utf16le"));
    expect(sniffMime(wide, "a.txt")).toBe("text/plain");
    const two = await extract(wide, "text/plain", L);
    expect(two.ok && two.pages[0].text).toBe("Presión arterial");
  });
  it("un PDF con bytes delante de la cabecera sigue siendo un PDF", () => {
    expect(sniffMime(joined(strToU8("\r\nbasura\r\n"), makePdf(["hola"])), "a.pdf")).toBe("application/pdf");
  });
});

describe("whyUnsupported", () => {
  const ole = (name: string) => joined(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), new Uint8Array(64), Buffer.from(name, "utf16le"));
  it("distingue contraseña, Office antiguo, archivo cortado y lo demás", () => {
    expect(whyUnsupported(ole("EncryptedPackage"))).toBe("encrypted");
    expect(whyUnsupported(ole("WordDocument"))).toBe("old_office");
    expect(whyUnsupported(makeDocx(docxBody("<w:p/>")).slice(0, 60))).toBe("corrupt");
    expect(whyUnsupported(zipSync({ "a.txt": strToU8("x") }))).toBe("unsupported_type");
    expect(sniffMime(strToU8("{\\rtf1 hola}"), "a.txt")).toBeNull();
  });
});

describe("Word", () => {
  it("cada fila de una tabla queda en una línea", async () => {
    const cell = (t: string) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
    const row = (...t: string[]) => `<w:tr>${t.map(cell).join("")}</w:tr>`;
    const r = await extract(makeDocx(docxBody(`<w:tbl>${row("Fármaco", "Dosis")}${row("Digoxina", "0,25 mg")}</w:tbl>`)), DOCX, L);
    expect(r.ok && r.pages[0].text).toBe("Fármaco | Dosis\nDigoxina | 0,25 mg");
  });
  it("las ecuaciones llegan en LaTeX", () => {
    const t = (s: string) => `<m:r><m:t>${s}</m:t></m:r>`;
    const eq = (s: string) => /<w:t>(.*)<\/w:t>/.exec(equationsToText(`<m:oMath>${s}</m:oMath>`, "w"))?.[1];
    expect(eq(`<m:sSup><m:e>${t("𝑥")}</m:e><m:sup>${t("2")}</m:sup></m:sSup>`)).toBe("${x}^{2}$");
    expect(eq(`<m:f><m:num>${t("Δ")}</m:num><m:den><m:rad><m:radPr/><m:deg/><m:e>${t("a&lt;b")}</m:e></m:rad></m:den></m:f>`)).toBe("$\\frac{\\Delta}{\\sqrt{a&lt;b}}$");
    expect(eq(`<m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub>${t("i=1")}</m:sub><m:sup>${t("n")}</m:sup><m:e>${t("i")}</m:e></m:nary>`)).toBe("$\\sum_{i=1}^{n} i$");
  });
});

describe("PowerPoint", () => {
  const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const slide = (t: string) => strToU8(`<p:sld ${ns}><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`);
  const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const rels = (...r: string[]) => strToU8(`<Relationships>${r.join("")}</Relationships>`);
  it("sigue el orden de la presentación, añade las notas y marca las que solo tienen imagen", async () => {
    const file = zipSync({
      "ppt/presentation.xml": strToU8(`<p:presentation ${ns}><p:sldIdLst><p:sldId id="1" r:id="rId2"/><p:sldId id="2" r:id="rId1"/><p:sldId id="3" r:id="rId3"/></p:sldIdLst></p:presentation>`),
      "ppt/_rels/presentation.xml.rels": rels(rel("rId1", "slide", "slides/slide1.xml"), rel("rId2", "slide", "slides/slide2.xml"), rel("rId3", "slide", "slides/slide3.xml")),
      "ppt/slides/slide1.xml": slide("Va segunda en la presentación"),
      "ppt/slides/slide2.xml": slide("Va primera en la presentación"),
      "ppt/slides/slide3.xml": strToU8(`<p:sld ${ns}><p:pic><a:blip r:embed="rId1"/></p:pic></p:sld>`),
      "ppt/slides/_rels/slide2.xml.rels": rels(rel("rId1", "notesSlide", "../notesSlides/notesSlide1.xml")),
      "ppt/slides/_rels/slide3.xml.rels": rels(rel("rId1", "image", "../media/image1.png")),
      "ppt/notesSlides/notesSlide1.xml": slide("Entra en el examen"),
      "ppt/media/image1.png": Uint8Array.from([0x89, 0x50, 0x4e, 0x47]),
    });
    const r = await extract(file, PPTX, L);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pages[0].text).toMatch(/^Va primera en la presentación\s+Notas: Entra en el examen$/);
    expect(r.pages[1].text).toBe("Va segunda en la presentación");
    expect(r.pages.map((p) => p.needsOcr)).toEqual([false, false, true]);
  });
});

describe("PDF", () => {
  it("una foto por página, todas pendientes de lectura", async () => {
    const r = await extract(photosToPdf([jpeg(1200, 1600), jpeg(1600, 1200)]), "application/pdf", L);
    expect(r.ok && r.pages).toEqual([1, 2].map((page) => ({ page, text: "", needsOcr: true })));
  });
  it("reconoce el texto que se copia como basura", () => {
    expect(isGarbled("\ue001\ue002\ue003 \ue004 a")).toBe(true);
    expect(isGarbled("El corazón\nbombea sangre")).toBe(false);
  });
});
