/** Comprueba la respuesta del modelo contra las páginas que vio. Mismo criterio que las flashcards. */
import { SourceIndex, MAX_COPIED_WORDS, MAX_QUOTE_CHARS, MIN_QUOTE_WORDS, normalize } from "../study/core/verify";
import type { SourcePage } from "../study/core/types";
import type { TutorChunk } from "./passages";
import type { RawCite, RawReply } from "./prompt";
import type { StoredCitation, TutorMode, TutorReply } from "./types";

export function verifyReply(raw: RawReply, mode: TutorMode, pages: SourcePage[], chunks: TutorChunk[]): TutorReply {
  const index = new SourceIndex(pages);
  const citations: Exclude<StoredCitation, { deleted: true }>[] = [];

  const resolve = (c: RawCite): number | null => {
    const q = normalize(c.quote);
    const n = q ? q.split(" ").length : 0;
    const quote = c.quote.trim();
    if (n < MIN_QUOTE_WORDS || n > MAX_COPIED_WORDS || quote.length > MAX_QUOTE_CHARS) return null;
    const found = index.locate(index.aliases.toSource.get(c.doc), c.page, q);
    if (!found) return null;
    const same = citations.findIndex((x) => x.upload_id === found.sourceId && x.page === found.page && normalize(x.quote) === q);
    if (same >= 0) return same;
    const chunk = chunks.find(
      (k) => k.upload_id === found.sourceId && k.page_start <= found.page && found.page <= k.page_end && normalize(k.content).includes(q),
    );
    citations.push({ upload_id: found.sourceId, page: found.page, quote, chunk_id: chunk?.id ?? null });
    return citations.length - 1;
  };
  const check = <T extends { text: string; cites: RawCite[] }>(list: T[]) =>
    list
      .filter((b) => b.text && !index.copiesTooMuch(b.text))
      .map((b) => ({ ...b, cites: [...new Set(b.cites.map(resolve).filter((i): i is number => i !== null))] }));

  const absent = raw.status === "no_esta";
  const blocks = absent ? [] : check(raw.blocks);
  const gaps = absent || mode !== "feynman" ? [] : check(raw.gaps);
  // Sin ninguna afirmación comprobada no se muestra lo que dijo el modelo (cero invención).
  const grounded = [...blocks, ...gaps].some((b) => b.cites.length > 0);

  if (!grounded) {
    const near = new Map<string, { upload_id: string; page: number }>();
    for (const c of chunks) if (c.score > 0) near.set(`${c.upload_id}#${c.page_start}`, { upload_id: c.upload_id, page: c.page_start });
    return {
      status: absent ? "no_esta" : "sin_respaldo",
      blocks: [],
      gaps: [],
      missing: absent && !index.copiesTooMuch(raw.missing) ? raw.missing : "",
      question: "",
      followups: absent ? raw.followups : [],
      card: null,
      citations: [],
      look_at: [...near.values()].slice(0, 3),
    };
  }

  // La tarjeta exige su propia cita comprobada, y en modo guiado delataría la respuesta.
  let card: TutorReply["card"] = null;
  if (raw.card && mode !== "guiar" && !index.copiesTooMuch(`${raw.card.front}\n${raw.card.back}`)) {
    const cite = resolve(raw.card.cite);
    if (cite !== null) card = { front: raw.card.front, back: raw.card.back, cite };
  }
  return {
    status: raw.status === "parcial" ? "parcial" : "respondida",
    blocks,
    gaps,
    missing: raw.status === "parcial" ? raw.missing : "",
    question: raw.question,
    followups: raw.followups,
    card,
    citations,
    look_at: [],
  };
}

/** Texto de una respuesta anterior para el historial del prompt. */
export function replyText(r: TutorReply): string {
  if (r.status === "no_esta" || r.status === "sin_respaldo") return `No está en el material. ${r.missing}`.trim();
  return [...r.blocks.map((b) => b.text), ...r.gaps.map((g) => `(${g.kind}) ${g.text}`), r.question].filter(Boolean).join(" ");
}
