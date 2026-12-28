import { describe, expect, it } from "vitest";
import { repairLatex } from "./latex";

describe("repairLatex", () => {
  it("repone la barra que se pierde al leer el JSON", () => {
    const lost = JSON.parse('"$\\frac{1}{2} \\times \\theta + \\beta \\rho \\neq \\nu$"') as string;
    expect(lost).not.toContain("\\");
    expect(repairLatex(lost)).toBe("$\\frac{1}{2} \\times \\theta + \\beta \\rho \\neq \\nu$");
  });
  it("no toca LaTeX correcto, saltos de línea ni tabuladores normales", () => {
    const ok = "Caso:\n\nuna paciente\tcon $\\frac{a}{b}$ y\nnivel u normal";
    expect(repairLatex(ok)).toBe(ok);
  });
});
