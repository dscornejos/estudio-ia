import type { ExtractErrorCode, ExtractLimits } from "../types";
import { listZipNames, readZip } from "../zip";
import { hasDoctypeOrEntity } from "./xml";

/**
 * Partes de un DOCX o PPTX en orden de lectura, con las imágenes de cada una. Lo usan la extracción (texto)
 * y la lectura de imágenes (páginas que solo tienen una foto o una captura pegada).
 */
type Fail = { ok: false; errorCode: ExtractErrorCode };
export type Slide = { xml: string; notes: string; images: string[] };

/** Formatos que sabemos abrir; EMF, WMF y TIFF no. */
const IMAGE = /\.(png|jpe?g|webp|bmp|gif)$/i;
const attr = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];

/** Relaciones de una parte: id → ruta dentro del zip. */
function relations(xml: string, dir: string): Map<string, { path: string; type: string }> {
  const out = new Map<string, { path: string; type: string }>();
  for (const [tag] of xml.matchAll(/<Relationship\s[^>]*>/g)) {
    const [id, target] = [attr(tag, "Id"), attr(tag, "Target")];
    if (!id || !target || attr(tag, "TargetMode") === "External") continue;
    const parts: string[] = [];
    for (const p of (target.startsWith("/") ? target.slice(1) : `${dir}/${target}`).split("/")) {
      if (p === "..") parts.pop();
      else if (p && p !== ".") parts.push(p);
    }
    out.set(id, { path: parts.join("/"), type: attr(tag, "Type")?.split("/").pop() ?? "" });
  }
  return out;
}

/** Imágenes mostradas en un trozo de XML, en orden y sin repetir. */
function shown(xml: string, rels: Map<string, { path: string }>): string[] {
  const ids = [...xml.matchAll(/<(?:a:blip|v:imagedata)\s[^>]*?r:(?:embed|id)="([^"]*)"/g)].map((m) => rels.get(m[1])?.path ?? "");
  return [...new Set(ids.filter((p) => IMAGE.test(p)))];
}

function texts(bytes: Uint8Array, wanted: (n: string) => boolean, limits: ExtractLimits): { ok: true; get: (n: string) => string | undefined } | Fail {
  const zip = readZip(bytes, wanted, limits);
  if (!zip.ok) return zip;
  const out: Record<string, string> = {};
  for (const [n, raw] of Object.entries(zip.files)) {
    out[n] = new TextDecoder("utf-8").decode(raw);
    if (hasDoctypeOrEntity(out[n])) return { ok: false, errorCode: "corrupt" };
  }
  return { ok: true, get: (n) => out[n] };
}

export function readSlides(bytes: Uint8Array, limits: ExtractLimits): { ok: true; slides: Slide[] } | Fail {
  const names = listZipNames(bytes, limits.maxZipEntries + 1);
  if (!names) return { ok: false, errorCode: "corrupt" };
  const byNumber = names
    .flatMap((n) => {
      const m = /^ppt\/slides\/slide(\d+)\.xml$/.exec(n);
      return m ? [{ n, num: Number(m[1]) }] : [];
    })
    .sort((a, b) => a.num - b.num)
    .map((x) => x.n);
  if (byNumber.length > limits.maxPages) return { ok: false, errorCode: "too_many_pages" };
  const zip = texts(bytes, (n) => /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/(slide\d+\.xml|_rels\/slide\d+\.xml\.rels)|notesSlides\/notesSlide\d+\.xml)$/.test(n), limits);
  if (!zip.ok) return zip;

  // El número del archivo es el orden en que se creó cada diapositiva; el que se ve está en la presentación.
  const order = relations(zip.get("ppt/_rels/presentation.xml.rels") ?? "", "ppt");
  const listed = [...(zip.get("ppt/presentation.xml") ?? "").matchAll(/<p:sldId\s[^>]*?r:id="([^"]*)"/g)].map((m) => order.get(m[1])?.path ?? "");
  const known = new Set(byNumber);
  const complete = listed.length === byNumber.length && new Set(listed).size === listed.length && listed.every((n) => known.has(n));

  const slides: Slide[] = [];
  for (const name of complete ? listed : byNumber) {
    const xml = zip.get(name);
    if (xml === undefined) return { ok: false, errorCode: "corrupt" };
    const rels = relations(zip.get(name.replace("slides/", "slides/_rels/") + ".rels") ?? "", "ppt/slides");
    const notes = [...rels.values()].find((r) => r.type === "notesSlide");
    slides.push({ xml, notes: (notes && zip.get(notes.path)) ?? "", images: shown(xml, rels) });
  }
  return { ok: true, slides };
}

/** Documento de Word: su XML y cómo encontrar las imágenes de un trozo. */
export function readDocument(bytes: Uint8Array, limits: ExtractLimits): { ok: true; xml: string; images: (part: string) => string[] } | Fail {
  const zip = texts(bytes, (n) => n === "word/document.xml" || n === "word/_rels/document.xml.rels", limits);
  if (!zip.ok) return zip;
  const xml = zip.get("word/document.xml");
  if (xml === undefined) return { ok: false, errorCode: "corrupt" };
  const rels = relations(zip.get("word/_rels/document.xml.rels") ?? "", "word");
  return { ok: true, xml, images: (part) => shown(part, rels) };
}

const PAGE_BREAK = /<w:lastRenderedPageBreak\s*\/>|<w:br\s[^>]*w:type\s*=\s*"page"[^>]*\/>/;
/** Las mismas páginas que cuenta la extracción de texto. */
export const splitPages = (xml: string): string[] => xml.split(PAGE_BREAK);
