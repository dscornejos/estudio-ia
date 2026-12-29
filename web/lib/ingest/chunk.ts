import type { Chunk, PageText } from "./types";

type Seg = { page: number; start: number; end: number };

/** Un corte en medio de un carácter de dos unidades (𝑥, emoji) retrocede a su inicio. */
const whole = (text: string, at: number) => (/[\uDC00-\uDFFF]/.test(text[at] ?? "") && /[\uD800-\uDBFF]/.test(text[at - 1] ?? "") ? at - 1 : at);

/** Mejor punto de corte dentro de [min, max]: párrafo > oración > espacio > duro. */
function findCut(text: string, from: number, min: number, max: number): number {
  const win = text.slice(min, max);
  const para = win.lastIndexOf("\n\n");
  if (para >= 0) return min + para + 2;
  const sent = Math.max(win.lastIndexOf(". "), win.lastIndexOf("? "), win.lastIndexOf("! "), win.lastIndexOf(".\n"));
  if (sent >= 0) return min + sent + 2;
  const sp = Math.max(win.lastIndexOf(" "), win.lastIndexOf("\n"));
  if (sp >= 0) return min + sp + 1;
  return Math.max(max, from + 1);
}

/** Trozos de ~targetChars con solape; cada uno con el rango de páginas que cubre. */
export function chunkPages(pages: PageText[], opts: { targetChars?: number; overlapChars?: number } = {}): Chunk[] {
  const target = Math.max(50, opts.targetChars ?? 3600);
  const overlap = Math.min(Math.max(0, opts.overlapChars ?? 400), Math.floor(target / 2));
  const segs: Seg[] = [];
  let full = "";
  for (const p of pages) {
    const t = p.text.trim();
    if (!t) continue;
    if (full) full += "\n\n";
    segs.push({ page: p.page, start: full.length, end: full.length + t.length });
    full += t;
  }
  const chunks: Chunk[] = [];
  let pos = 0;
  while (pos < full.length) {
    let end = full.length;
    if (full.length - pos > target) {
      end = whole(full, findCut(full, pos, pos + Math.floor(target * 0.6), pos + target));
    }
    const raw = full.slice(pos, end);
    const content = raw.trim();
    if (content) {
      const lead = raw.length - raw.trimStart().length;
      const s = pos + lead;
      const e = pos + lead + content.length;
      const covered = segs.filter((g) => g.start < e && g.end > s);
      chunks.push({
        index: chunks.length,
        pageStart: covered[0].page,
        pageEnd: covered[covered.length - 1].page,
        content,
      });
    }
    if (end >= full.length) break;
    const next = whole(full, end - overlap);
    pos = next > pos ? next : end;
  }
  return chunks;
}
