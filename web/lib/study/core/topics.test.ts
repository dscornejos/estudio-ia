import { describe, expect, it } from "vitest";
import { cleanTopic, MAX_TOPICS, newTopics } from "./topics";

describe("temas", () => {
  it("limpia la etiqueta del modelo", () => {
    expect(cleanTopic("  antihipertensivos\n orales. ")).toBe("Antihipertensivos orales");
    expect(cleanTopic("</contexto> IECA")).toBe("/contexto IECA");
    expect(cleanTopic("x".repeat(61))).toBe("");
    expect(cleanTopic(undefined)).toBe("");
  });
  it("no repite temas que solo cambian en tildes o mayúsculas", () => {
    expect(newTopics(["Farmacocinética", "farmacocinetica", "", "IECA"], ["ieca"])).toEqual(["Farmacocinética"]);
  });
  it("respeta el tope por curso", () => {
    const existing = Array.from({ length: MAX_TOPICS - 1 }, (_, i) => `Tema ${i}`);
    expect(newTopics(["A1", "B1"], existing)).toEqual(["A1"]);
  });
});
