import { describe, expect, it } from "vitest";
import { polishCard, repairLatex } from "./card-quality";

const p = (front: string, back: string) => polishCard({ front, back });

describe("polishCard", () => {
  it("quita la referencia al material y deja una pregunta que se entiende sola", () => {
    expect(p("Según el texto, ¿qué fármaco produce tos seca?", "Los IECA")).toEqual({ front: "¿Qué fármaco produce tos seca?", back: "Los IECA" });
    expect(p("¿Según el material, qué es la mitosis?", "División celular")?.front).toBe("¿Qué es la mitosis?");
  });
  it("descarta las que dependen de tener el material delante", () => {
    expect(p("¿Qué se muestra en la página?", "Un gráfico")).toBeNull();
    expect(p("¿Qué ejemplo aparece en este texto?", "El reloj")).toBeNull();
  });
  it("no confunde un texto o material que es parte del tema", () => {
    expect(p("¿Qué garantiza el texto constitucional en el material genético?", "La dignidad")).not.toBeNull();
  });
  it("descarta respuestas de sí/no o verdadero/falso", () => {
    for (const b of ["Sí.", "No", "Verdadero", "falso.", "True"]) expect(p("¿Los IECA causan tos?", b)).toBeNull();
  });
  it("descarta la que regala la respuesta, salvo que sea una elección entre opciones", () => {
    expect(p("¿Qué hace la bomba de sodio y potasio con el sodio?", "sodio")).toBeNull();
    expect(p("¿Produce más tos un IECA o un ARA-II?", "Un IECA")).not.toBeNull();
  });
  it("descarta tarjetas desmedidas", () => {
    expect(p("¿Qué es?", "x ".repeat(400))).toBeNull();
    expect(p("x ".repeat(300), "y")).toBeNull();
  });
  it("convierte huecos de otros formatos a uno solo", () => {
    expect(p("La capital de Perú es {{c1::Lima}}.", "Lima")).toEqual({ front: "La capital de Perú es _____.", back: "Lima" });
    expect(p("She ___ to school.", "goes")?.front).toBe("She _____ to school.");
    expect(p("$x_{1}$ y $a__b$: ¿qué suman?", "$c$")?.front).toContain("$x_{1}$");
  });
});

describe("repairLatex", () => {
  it("recupera comandos que el JSON convirtió en caracteres de control", () => {
    expect(repairLatex("$\frac{a}{b} \beta \theta \rho \times$")).toBe("$\\frac{a}{b} \\beta \\theta \\rho \\times$");
  });
  it("no toca tabuladores ni saltos de línea normales", () => {
    expect(repairLatex("uno\tdos\r\ntres")).toBe("uno\tdos\r\ntres");
  });
});
