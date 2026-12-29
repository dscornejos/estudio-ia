import type { ExtractLimits, ExtractResult, PageText } from "../types";
import { readSlides } from "./office";
import { equationsToText } from "./omml";
import { finish, MIN_CHARS_FOR_TEXT, nonBlank, normalizeSpaces } from "./pages";
import { pagesText, tokenize } from "./xml";

const MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation" as const;

const textOf = (xml: string) => normalizeSpaces(pagesText(tokenize(equationsToText(xml, "a"), "a")).join("\n"));

/** Notas del orador, sin los campos automáticos (número de diapositiva, fecha). */
const notesOf = (xml: string) => textOf(xml.replace(/<a:fld[\s>][\s\S]*?<\/a:fld>/g, ""));

export function extractPptx(bytes: Uint8Array, limits: ExtractLimits): ExtractResult {
  const deck = readSlides(bytes, limits);
  if (!deck.ok) return deck;
  if (deck.slides.length === 0) return { ok: false, errorCode: "no_text" };
  const pages: PageText[] = deck.slides.map((s, i) => {
    const text = textOf(s.xml);
    const notes = notesOf(s.notes);
    return {
      page: i + 1,
      text: [text, notes && `Notas: ${notes}`].filter(Boolean).join("\n\n"),
      needsOcr: nonBlank(text) < MIN_CHARS_FOR_TEXT && s.images.length > 0,
    };
  });
  return finish(MIME, pages);
}
