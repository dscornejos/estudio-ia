import { describe, expect, it } from "vitest";
import { apportion, questionPool, selectPages, splitTopics } from "./select";
import type { SourcePage } from "./types";

const page = (n: number, text: string, kind: SourcePage["kind"] = "book"): SourcePage => ({ sourceId: "b", kind, page: n, text });
const filler = "texto de relleno sin relación ".repeat(30);

describe("apportion", () => {
  it("siempre suma n y respeta los pesos", () => {
    expect(apportion(10, [50, 30, 20])).toEqual([5, 3, 2]);
    expect(apportion(7, [1, 1, 1]).reduce((a, b) => a + b)).toBe(7);
    expect(apportion(5, [0, 0])).toEqual([0, 0]);
    expect(apportion(3, [Number.NaN, 1])).toEqual([0, 3]);
  });
});

describe("splitTopics", () => {
  it("llena cada llamada sin perder preguntas", () => {
    expect(splitTopics([{ name: "a", count: 5 }, { name: "b", count: 3 }], [4, 4])).toEqual([
      [{ name: "a", count: 4 }],
      [{ name: "a", count: 1 }, { name: "b", count: 3 }],
    ]);
  });
});

describe("questionPool", () => {
  it("no pregunta sobre el sílabo si hay otro material", () => {
    const pages = [page(1, filler, "syllabus"), page(2, filler, "past_exam"), page(3, filler)];
    expect(questionPool(pages).map((p) => p.page)).toEqual([3]);
    expect(questionPool(pages.slice(0, 2)).map((p) => p.page)).toEqual([2]);
    expect(questionPool(pages.slice(0, 1)).map((p) => p.page)).toEqual([1]);
  });
});

describe("selectPages", () => {
  const book = Array.from({ length: 40 }, (_, i) => page(i + 1, (i === 30 ? "Integrales por partes. Las integrales se resuelven. Otra de integrales. Más integrales. " : "") + filler));
  const pageSize = filler.length;

  it("elige las páginas del tema aunque estén al final del libro", () => {
    const [sel] = selectPages(book, [[{ name: "Integrales", count: 5 }]], pageSize * 5);
    expect(sel.map((p) => p.page)).toContain(31);
  });

  it("sin temas, cada llamada y cada generación leen tramos distintos y dentro del tope", () => {
    const a = selectPages(book, [[], []], pageSize * 5, 0);
    const b = selectPages(book, [[], []], pageSize * 5, 1);
    const first = (x: SourcePage[]) => x[0].page;
    expect(new Set([first(a[0]), first(a[1]), first(b[0]), first(b[1])]).size).toBe(4);
    for (const s of [...a, ...b]) expect(s.reduce((n, p) => n + p.text.length, 0)).toBeLessThanOrEqual(pageSize * 5);
  });

  it("nunca deja una llamada sin páginas", () => {
    for (const s of selectPages([page(1, filler)], [[], [], []], 100, 7)) expect(s).toHaveLength(1);
  });
});
