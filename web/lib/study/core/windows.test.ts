import { describe, expect, it } from "vitest";
import type { SourcePage } from "./types";
import { cardWindows, pageKey, pickWindows, planSample } from "./windows";

const page = (sourceId: string, n: number, chars = 1000, kind: SourcePage["kind"] = "notes"): SourcePage => ({ sourceId, kind, page: n, text: "a".repeat(chars) });

describe("cardWindows", () => {
  it("agrupa páginas sin mezclar documentos ni superar el tamaño", () => {
    const w = cardWindows([page("a", 1), page("a", 2), page("a", 3), page("b", 1)], 2000);
    expect(w.map((x) => x.map((p) => pageKey(p)))).toEqual([["a#1", "a#2"], ["a#3"], ["b#1"]]);
  });
  it("deja fuera el sílabo, los índices y las páginas vacías si hay más material", () => {
    const toc = { ...page("a", 1), text: Array.from({ length: 8 }, (_, i) => `Capítulo ${i} ........ ${i * 10}`).join("\n") };
    const w = cardWindows([toc, page("a", 2), page("a", 3, 5), page("s", 1, 1000, "syllabus")]);
    expect(w.flat().map(pageKey)).toEqual(["a#2"]);
  });
  it("si solo hay sílabo, lo usa", () => {
    expect(cardWindows([page("s", 1, 1000, "syllabus")]).flat()).toHaveLength(1);
  });
});

describe("pickWindows", () => {
  const windows = cardWindows([page("a", 1), page("a", 2), page("a", 3), page("b", 1), page("b", 2)], 1000);
  const ids = (w: SourcePage[][]) => w.map((x) => pageKey(x[0]));
  it("sin tarjetas previas alterna documentos desde el principio", () => {
    expect(ids(pickWindows(windows, new Map(), 3))).toEqual(["a#1", "b#1", "a#2"]);
  });
  it("prefiere lo que aún no tiene tarjetas", () => {
    expect(ids(pickWindows(windows, new Map([["a#1", 5], ["b#1", 3]]), 2))).toEqual(["a#2", "b#2"]);
  });
  it("cuando todo está cubierto, sigue por lo menos cubierto", () => {
    const cov = new Map([["a#1", 5], ["a#2", 4], ["a#3", 1], ["b#1", 3], ["b#2", 6]]);
    expect(ids(pickWindows(windows, cov, 1))).toEqual(["a#3"]);
  });
});

describe("planSample", () => {
  it("toma el sílabo primero y luego un poco de cada documento", () => {
    const pages = [page("a", 1, 3000), page("a", 2, 3000), page("a", 3, 3000), page("b", 1, 3000), page("s", 1, 1000, "syllabus")];
    expect(planSample(pages, 10_000).map(pageKey)).toEqual(["s#1", "a#1", "b#1", "a#2"]);
  });
  it("recorta una página enorme en vez de mandarla entera", () => {
    expect(planSample([page("a", 1, 90_000)], 10_000)[0].text.length).toBe(10_000);
  });
});
