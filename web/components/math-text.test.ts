import { describe, expect, it, vi } from "vitest";

vi.mock("katex", () => ({ default: { renderToString: () => "" } }));
vi.mock("katex/dist/katex.min.css", () => ({}));
import { splitMath } from "./math-text";

describe("splitMath", () => {
  it("separa texto, fórmulas en línea y en bloque", () => {
    expect(splitMath("Resuelve $x^2=4$ y luego $$\\int_0^1 x\\,dx$$ fin")).toEqual([
      { math: false, display: false, value: "Resuelve " },
      { math: true, display: false, value: "x^2=4" },
      { math: false, display: false, value: " y luego " },
      { math: true, display: true, value: "\\int_0^1 x\\,dx" },
      { math: false, display: false, value: " fin" },
    ]);
  });
  it("acepta \\( \\) y \\[ \\], y no confunde dos precios con una fórmula", () => {
    expect(splitMath("Sea \\(x\\) y \\[y\\]").filter((p) => p.math)).toEqual([
      { math: true, display: false, value: "x" },
      { math: true, display: true, value: "y" },
    ]);
    expect(splitMath("Cuesta $5 y luego $10 más").some((p) => p.math)).toBe(false);
    expect(splitMath("Si $5$ es primo").filter((p) => p.math)).toHaveLength(1);
  });
  it("un signo $ suelto (precio) no es fórmula", () => {
    expect(splitMath("Cuesta $5 hoy")).toEqual([{ math: false, display: false, value: "Cuesta $5 hoy" }]);
  });
});
