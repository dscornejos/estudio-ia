import { jpegSize } from "@/lib/study/jpeg";

const A4_WIDTH = 595;

/** Une fotos JPEG en un PDF, una por página y sin volver a comprimirlas. */
export function photosToPdf(photos: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const add = (p: Uint8Array | string) => {
    const bytes = typeof p === "string" ? enc.encode(p) : p;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: () => void) => {
    offsets.push(length);
    add(`${offsets.length} 0 obj\n`);
    body();
    add("\nendobj\n");
  };
  // Objetos: 1 catálogo, 2 lista de páginas y, por foto, página, imagen y dibujo.
  add("%PDF-1.4\n%âãÏÓ\n");
  object(() => add("<< /Type /Catalog /Pages 2 0 R >>"));
  object(() => add(`<< /Type /Pages /Count ${photos.length} /Kids [${photos.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`));
  photos.forEach((photo, i) => {
    const size = jpegSize(photo);
    if (!size) throw new Error("jpeg");
    const [w, h] = [A4_WIDTH, Math.round((A4_WIDTH * size.height) / size.width)];
    const id = 3 + i * 3;
    const draw = `q ${w} 0 0 ${h} 0 0 cm /F Do Q`;
    object(() => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /F ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`));
    object(() => {
      add(`<< /Type /XObject /Subtype /Image /Width ${size.width} /Height ${size.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${photo.length} >>\nstream\n`);
      add(photo);
      add("\nendstream");
    });
    object(() => add(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
  });
  const xref = length;
  add(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  add(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
