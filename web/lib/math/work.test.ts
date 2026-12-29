import { describe, expect, it } from "vitest";
import { reviewWork } from "./work";

const L = (...l: string[]) => l.join("\n");
const issue = (...l: string[]) => {
  const r = reviewWork(L(...l));
  return r.issue ? `${r.issue.line + 1}<${r.issue.from + 1}:${r.issue.why}` : `ok:${r.checked}`;
};

describe("reviewWork: desarrollos correctos", () => {
  it.each([
    [["2x + 3 = 7", "2x = 4", "x = 2"], 2],
    [["x^2 - 5x + 6 = 0", "(x-2)(x-3) = 0", "x = 2, x = 3"], 3],
    [["x^2 = 9", "x1 = 3", "x2 = -3"], 2],
    [["(x+1)^2 - 1", "x^2 + 2x + 1 - 1", "x^2 + 2x", "x(x+2)"], 3],
    [["x/5 = 40", "x = 200"], 1],
    [["x = 6/2 = 3"], 1],
    [["v = 100/5", "v = 20 m/s"], 1],
    [["v = d/t", "t = d/v"], 1],
    [["sen(x)^2 + cos(x)^2", "= 1"], 1],
    [["ln(x) = 2", "x = e^2", "x ≈ 7.39"], 2],
    [["3x = 10", "x = 3.33"], 1],
    [["√(x+3) = x - 3", "x + 3 = (x-3)^2"], 0],
    [["3/4 + 1/2", "3/4 + 2/4", "5/4"], 2],
    [["2/(x-1) = 4", "2 = 4(x-1)", "x = 1.5"], 2],
    [["2x + 3y = 6", "4x + 6y = 12"], 1],
    [["x^2 - 6x + 9 = 0", "(x-3)^2 = 0", "x = 3"], 2],
  ])("%j", (lines, n) => expect(issue(...lines)).toBe(`ok:${n}`));
});

describe("reviewWork: encuentra la primera línea que no cuadra", () => {
  it.each([
    [["2x + 3 = 7", "2x = 10", "x = 5"], "2<1:soluciones"],
    [["2x + 3 = 7", "2x = 4", "x = 8"], "3<2:no_cumple"],
    [["(x+1)^2", "x^2 + 1"], "2<1:distinto"],
    [["x^2 = 3x", "x = 3x/x", "x = 3"], "2<1:pierde"],
    [["x^2 - 3x = 0", "x - 3 = 0"], "2<1:pierde"],
    [["3/4 + 1/2", "4/6"], "2<1:distinto"],
    [["x = 6/2 = 4"], "1<1:distinto"],
    [["v = d/t", "t = v/d"], "2<1:no_cumple"],
    [["", "5(x - 2) = 10", "", "5x - 2 = 10"], "4<2:soluciones"],
  ])("%j → %s", (lines, r) => expect(issue(...lines)).toBe(r));
});

describe("reviewWork: ante la duda no acusa", () => {
  it.each([
    [["y = x^2", "y' = 2x"]],
    [["f(x) = x^2", "f'(x) = 2x"]],
    [["v = d/t", "v = 100/5", "v = 20"]],
    [["F = m a", "F = 5 kg * 2 m/s^2", "F = 10 N"]],
    [["F = 5 * 2", "F = 10 N"]],
    [["2x + 1", "2*3 + 1", "7"]],
    [["primero despejo", "x > 3", "x + y = 2", "2x - y = 1"]],
    [["100 m / 5 s", "20 m/s"]],
    [["x = 2 ± 3"]],
    [["x^2 + 1 = 0", "x^2 = -1"]],
    [["a + b", "c + d"]],
    [["x - 3 = 0", "x = 3", "x + 2 = 0", "x = -2"]],
    [["x^2 - x - 6 = 0", "(x-3)(x+2) = 0", "x - 3 = 0", "x = 3", "x + 2 = 0", "x = -2"]],
    [["x = \\valueOf x", "x = 2"]],
  ])("%j", (lines) => expect(reviewWork(L(...lines)).issue).toBeNull());
  it("dice qué líneas no pudo leer", () => expect(reviewWork(L("2x = 4", "divido entre dos", "x = 2"))).toEqual({ issue: null, checked: 1, skipped: [1] }));
  it("no tarda con entradas enormes", () => {
    const t = Date.now();
    reviewWork(Array.from({ length: 40 }, (_, i) => `sin(x)^${i + 2} + x^2 = cos(${i + 1}x)/3`).join("\n"));
    expect(Date.now() - t).toBeLessThan(2000);
  });
});
