import type { ExtractLimits, ExtractResult, PageText } from "../types";
import { listZipNames, readZip } from "../zip";
import { finish, normalizeSpaces } from "./pages";
import { hasDoctypeOrEntity, tokenize } from "./xml";

const MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation" as const;
const SLIDE = /^ppt\/slides\/slide(\d+)\.xml$/;

export function extractPptx(bytes: Uint8Array, limits: ExtractLimits): ExtractResult {
  const names = listZipNames(bytes, limits.maxZipEntries + 1);
  if (!names) return { ok: false, errorCode: "corrupt" };
  const slides = names
    .map((n) => ({ n, idx: SLIDE.exec(n) }))
    .filter((x) => x.idx)
    .map((x) => ({ name: x.n, num: Number(x.idx![1]) }))
    .sort((a, b) => a.num - b.num);
  if (slides.length > limits.maxPages) return { ok: false, errorCode: "too_many_pages" };
  const set = new Set(slides.map((s) => s.name));
  const zip = readZip(bytes, (n) => set.has(n), limits);
  if (!zip.ok) return zip;

  const pages: PageText[] = [];
  for (const [i, s] of slides.entries()) {
    const raw = zip.files[s.name];
    if (!raw) return { ok: false, errorCode: "corrupt" };
    const xml = new TextDecoder("utf-8").decode(raw);
    if (hasDoctypeOrEntity(xml)) return { ok: false, errorCode: "corrupt" };
    let text = "";
    for (const t of tokenize(xml, "a")) {
      if (t.kind === "text") text += t.text;
      else if (t.kind === "pEnd") text += "\n";
    }
    pages.push({ page: i + 1, text: normalizeSpaces(text), needsOcr: false });
  }
  if (pages.length === 0) return { ok: false, errorCode: "no_text" };
  return finish(MIME, pages);
}
