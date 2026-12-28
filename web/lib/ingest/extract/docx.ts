import type { ExtractLimits, ExtractResult, PageText } from "../types";
import { readZip } from "../zip";
import { finish, normalizeSpaces } from "./pages";
import { dropHiddenRuns, hasDoctypeOrEntity, tokenize } from "./xml";

const MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document" as const;

export function extractDocx(bytes: Uint8Array, limits: ExtractLimits): ExtractResult {
  const zip = readZip(bytes, (n) => n === "word/document.xml", limits);
  if (!zip.ok) return zip;
  const raw = zip.files["word/document.xml"];
  if (!raw) return { ok: false, errorCode: "corrupt" };
  const xml = new TextDecoder("utf-8").decode(raw);
  if (hasDoctypeOrEntity(xml)) return { ok: false, errorCode: "corrupt" };

  const pages: string[] = [];
  let cur = "";
  for (const t of tokenize(dropHiddenRuns(xml), "w")) {
    if (t.kind === "text") cur += t.text;
    else if (t.kind === "tab") cur += "\t";
    else if (t.kind === "pEnd") cur += "\n";
    else {
      pages.push(cur);
      cur = "";
      if (pages.length > limits.maxPages) return { ok: false, errorCode: "too_many_pages" };
    }
  }
  pages.push(cur);
  if (pages.length > limits.maxPages) return { ok: false, errorCode: "too_many_pages" };
  const out: PageText[] = pages.map((p, i) => ({ page: i + 1, text: normalizeSpaces(p), needsOcr: false }));
  return finish(MIME, out);
}
