import { describe, expect, it } from "vitest";
import { CALCULO, FARMACO } from "./__fixtures__/material";
import { normalize, SourceIndex, verifyItems, type RawItem } from "./verify";

const base: Omit<RawItem, "doc" | "page" | "quote"> = {
  type: "flashcard",
  format: "definicion",
  origin: "inspirado",
  front: "¿Por qué los IECA causan tos?",
  back: "Por acumulación de bradicinina.",
  options: [],
  solution_steps: [],
};
const pages = [...FARMACO, ...CALCULO];
const index = () => new SourceIndex(pages); // d1 = up-farmaco, d2 = up-calculo

describe("normalize", () => {
  it("ignora mayúsculas, puntuación y guiones de fin de línea", () => {
    expect(normalize("Bradi-\ncinina, TOS  seca!")).toBe("bradicinina tos seca");
  });
});

describe("verifyItems", () => {
  it("acepta una cita literal en la página indicada y devuelve el sourceId real", () => {
    const { ok, discarded } = verifyItems(
      [{ ...base, doc: "d1", page: 3, quote: "pueden causar tos seca persistente por acumulación de bradicinina" }],
      index(),
    );
    expect(discarded).toEqual([]);
    expect(ok[0].source).toEqual({
      source_id: "up-farmaco",
      page: 3,
      quote: "pueden causar tos seca persistente por acumulación de bradicinina",
    });
  });

  it("corrige la página si la cita está en otra", () => {
    const { ok } = verifyItems([{ ...base, doc: "d1", page: 1, quote: "El efecto adverso más grave es el angioedema" }], index());
    expect(ok[0].source.page).toBe(3);
    expect(ok[0].source.page_corrected_from).toBe(1);
  });

  it("descarta citas inventadas, cortas o largas", () => {
    const long = Array.from({ length: 60 }, (_, i) => `palabra${i}`).join(" ");
    const { ok, discarded } = verifyItems(
      [
        { ...base, doc: "d1", page: 1, quote: "los betabloqueantes curan la diabetes tipo uno" },
        { ...base, doc: "d1", page: 1, quote: "betabloqueantes" },
        { ...base, doc: "d1", page: 1, quote: long },
      ],
      index(),
    );
    expect(ok).toEqual([]);
    expect(discarded.map((d) => d.reason)).toEqual(["cita_no_encontrada", "cita_demasiado_corta", "cita_demasiado_larga"]);
  });

  it("no acepta coincidencias de media palabra", () => {
    const { ok } = verifyItems([{ ...base, doc: "d1", page: 3, quote: "ivos de la enzima convertidora" }], index());
    expect(ok).toEqual([]);
  });

  it("descarta ítems que copian más de 50 palabras seguidas del material (REQ-032)", () => {
    const longText = Array.from({ length: 80 }, (_, i) => `termino${i}`).join(" ");
    const idx = new SourceIndex([{ sourceId: "x", kind: "book", page: 1, text: longText }]);
    const copied = longText.split(" ").slice(5, 57).join(" "); // 52 palabras seguidas
    const fine = longText.split(" ").slice(5, 55).join(" "); // 50 palabras: permitido
    const { ok, discarded } = verifyItems(
      [
        { ...base, back: copied, doc: "d1", page: 1, quote: "termino1 termino2 termino3 termino4 termino5" },
        { ...base, back: fine, doc: "d1", page: 1, quote: "termino1 termino2 termino3 termino4 termino5" },
      ],
      idx,
    );
    expect(discarded.map((d) => d.reason)).toEqual(["copia_textual_excesiva"]);
    expect(ok).toHaveLength(1);
  });

  it("una cita corta no se busca en otros documentos", () => {
    const { ok } = verifyItems([{ ...base, doc: "d1", page: 1, quote: "mide su razón de cambio instantánea" }], index());
    expect(ok).toEqual([]);
  });

  it("detecta copias que cruzan el salto de página", () => {
    const w = Array.from({ length: 80 }, (_, i) => `voz${i}`);
    const idx = new SourceIndex([
      { sourceId: "x", kind: "book", page: 2, text: w.slice(40).join(" ") },
      { sourceId: "x", kind: "book", page: 1, text: w.slice(0, 40).join(" ") },
    ]);
    const { discarded } = verifyItems(
      [{ ...base, back: w.slice(10, 70).join(" "), doc: "d1", page: 1, quote: "voz1 voz2 voz3 voz4 voz5" }],
      idx,
    );
    expect(discarded.map((d) => d.reason)).toEqual(["copia_textual_excesiva"]);
  });

  it("acepta mcq con espacios sobrantes y rechaza opciones duplicadas", () => {
    const m = { ...base, type: "mcq" as const, doc: "d2", page: 12, quote: "mide su razón de cambio instantánea" };
    const { ok, discarded } = verifyItems(
      [
        { ...m, options: [" a", "b ", "c", "d"], back: "b" },
        { ...m, options: ["a", "A", "c", "d"], back: "a" },
      ],
      index(),
    );
    expect(ok[0].options).toEqual(["a", "b", "c", "d"]);
    expect(discarded.map((d) => d.reason)).toEqual(["opciones_invalidas"]);
  });

  it("en las fórmulas el signo cuenta: $1$ y $-1$ son opciones distintas", () => {
    const m = { ...base, type: "mcq" as const, doc: "d2", page: 12, quote: "mide su razón de cambio instantánea" };
    const { ok, discarded } = verifyItems(
      [
        { ...m, options: ["$1$", "$-1$", "$x+1$", "$x-1$"], back: "$-1$" },
        { ...m, options: ["$x + 1$", "$x+1$", "c", "d"], back: "c" },
      ],
      index(),
    );
    expect(ok).toHaveLength(1);
    expect(discarded.map((d) => d.reason)).toEqual(["opciones_invalidas"]);
  });

  it("descarta mcq cuya respuesta no es una de las opciones", () => {
    const { discarded } = verifyItems(
      [
        {
          ...base,
          type: "mcq",
          options: ["a", "b", "c", "d"],
          back: "e",
          doc: "d2",
          page: 12,
          quote: "mide su razón de cambio instantánea",
        },
      ],
      index(),
    );
    expect(discarded[0].reason).toBe("opciones_invalidas");
  });
});
