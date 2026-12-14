import { strToU8, zipSync } from "fflate";

/** PDF mínimo válido con una página por entrada ("" = página sin texto). */
export function makePdf(pageTexts: string[]): Uint8Array {
  const objs: string[] = [];
  const n = pageTexts.length;
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${pageTexts.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] /Count ${n} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pageTexts.forEach((t, i) => {
    const stream = t ? `BT /F1 12 Tf 50 700 Td (${t.replace(/[()\\]/g, "")}) Tj ET` : "";
    objs.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
    );
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return strToU8(out);
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
export function makeDocx(documentXml: string): Uint8Array {
  return zipSync({ "[Content_Types].xml": strToU8("<Types/>"), "word/document.xml": strToU8(documentXml) });
}
export function docxBody(inner: string): string {
  return `<?xml version="1.0"?><w:document ${W}><w:body>${inner}</w:body></w:document>`;
}

const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
export function makePptx(slides: Record<number, string[]>): Uint8Array {
  const files: Record<string, Uint8Array> = { "ppt/presentation.xml": strToU8("<p/>") };
  for (const [n, paras] of Object.entries(slides)) {
    files[`ppt/slides/slide${n}.xml`] = strToU8(
      `<p:sld ${A}>${paras.map((t) => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`).join("")}</p:sld>`,
    );
  }
  return zipSync(files);
}

export const MZ_EXE = Uint8Array.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0xff, 0xff]);
