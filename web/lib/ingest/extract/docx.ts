import type { ExtractLimits, ExtractResult, PageText } from "../types";
import { readDocument, splitPages } from "./office";
import { equationsToText } from "./omml";
import { finish, MIN_CHARS_FOR_TEXT, nonBlank, normalizeSpaces } from "./pages";
import { dropHiddenRuns, pagesText, tokenize } from "./xml";

const MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document" as const;

export function extractDocx(bytes: Uint8Array, limits: ExtractLimits): ExtractResult {
  const doc = readDocument(bytes, limits);
  if (!doc.ok) return doc;
  const pages = pagesText(tokenize(equationsToText(dropHiddenRuns(doc.xml), "w"), "w"));
  if (pages.length > limits.maxPages) return { ok: false, errorCode: "too_many_pages" };
  const parts = splitPages(doc.xml);
  const out: PageText[] = pages.map((p, i) => {
    const text = normalizeSpaces(p);
    // Una página con solo una foto o una captura pegada: su texto está en la imagen.
    return { page: i + 1, text, needsOcr: nonBlank(text) < MIN_CHARS_FOR_TEXT && doc.images(parts[i] ?? "").length > 0 };
  });
  return finish(MIME, out);
}
