import { describe, expect, it } from "vitest";
import { chunkPages } from "./chunk";

const pg = (page: number, text: string) => ({ page, text, needsOcr: false });

describe("chunkPages", () => {
  it("una página corta → un trozo", () => {
    expect(chunkPages([pg(1, "hola mundo")])).toEqual([{ index: 0, pageStart: 1, pageEnd: 1, content: "hola mundo" }]);
  });
  it("ignora páginas vacías y nunca crea trozos vacíos", () => {
    const c = chunkPages([pg(1, ""), pg(2, "  "), pg(3, "texto")]);
    expect(c).toHaveLength(1);
    expect(c[0].pageStart).toBe(3);
  });
  it("rangos de página correctos y solape", () => {
    const pages = [1, 2, 3, 4].map((n) => pg(n, `Pagina ${n}. ` + "palabra ".repeat(150)));
    const c = chunkPages(pages, { targetChars: 1000, overlapChars: 100 });
    expect(c.length).toBeGreaterThan(3);
    expect(c.map((x) => x.index)).toEqual(c.map((_, i) => i));
    for (const x of c) {
      expect(x.content.trim()).not.toBe("");
      expect(x.content.length).toBeLessThanOrEqual(1000);
      expect(x.pageStart).toBeLessThanOrEqual(x.pageEnd);
    }
    expect(c[0].pageStart).toBe(1);
    expect(c.at(-1)!.pageEnd).toBe(4);
    expect(c.some((x) => x.pageEnd > x.pageStart)).toBe(true);
    const pageStarts = c.map((x) => x.pageStart);
    expect([...pageStarts].sort()).toEqual(pageStarts);
  });
  it("corta en límite de párrafo cuando puede", () => {
    const a = "a".repeat(700);
    const c = chunkPages([pg(1, `${a}\n\n${"b ".repeat(400)}`)], { targetChars: 1000, overlapChars: 0 });
    expect(c[0].content).toBe(a);
  });
  it("por defecto 3600/400", () => {
    const c = chunkPages([pg(1, "palabra ".repeat(2000))]);
    expect(c.length).toBeGreaterThan(3);
    expect(c.every((x) => x.content.length <= 3600)).toBe(true);
  });
  it("no parte letras matemáticas (𝑥 ocupa dos unidades): Postgres rechazaría el trozo", () => {
    for (const text of ["𝑥".repeat(900), `a${"𝑥".repeat(900)}`, "𝑥𝑦 = 𝑧 ".repeat(200)]) {
      for (const c of chunkPages([pg(1, text)], { targetChars: 101, overlapChars: 15 })) expect(c.content.isWellFormed()).toBe(true);
    }
  });
  it("sin entrada → []", () => expect(chunkPages([])).toEqual([]));
});
