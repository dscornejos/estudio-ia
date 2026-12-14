import { describe, expect, it } from "vitest";
import { dedupeItems, isNearDuplicate } from "./dedupe";

describe("dedupeItems", () => {
  it("quita preguntas casi idénticas y conserva la primera", () => {
    const items = [
      { front: "¿Cuál es la función de la mitocondria?", back: "Producir ATP" },
      { front: "Cuál es la función de las mitocondrias", back: "Generar ATP" },
      { front: "¿Qué es la fotosíntesis?", back: "Conversión de luz en energía química" },
    ];
    const { kept, removed } = dedupeItems(items);
    expect(kept.map((i) => i.front)).toEqual([items[0].front, items[2].front]);
    expect(removed).toBe(1);
  });

  it("descarta los que ya existían", () => {
    const { kept } = dedupeItems([{ front: "Define la derivada de una función", back: "x" }], [{ front: "Define la derivada de una función.", back: "y" }]);
    expect(kept).toHaveLength(0);
  });

  it("no confunde preguntas distintas con vocabulario compartido", () => {
    expect(isNearDuplicate({ front: "¿Qué es la mitosis?", back: "División celular" }, { front: "¿Qué es la meiosis?", back: "Formación de gametos" })).toBe(false);
  });
});
