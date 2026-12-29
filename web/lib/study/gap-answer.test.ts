import { describe, expect, it } from "vitest";
import { checkGap, oneTypo, vocabulary } from "./gap-answer";

describe("checkGap", () => {
  it("acepta mayúsculas, espacios y puntuación; avisa si faltan tildes", () => {
    expect(checkGap("  Enzima  convertidora. ", "enzima convertidora")).toEqual({ ok: true, spelling: false });
    expect(checkGap("inflamacion", "inflamación")).toEqual({ ok: true, spelling: true });
  });
  it("perdona una errata en palabras largas y solo una", () => {
    expect(checkGap("angiotesina", "angiotensina")).toEqual({ ok: true, spelling: true });
    expect(checkGap("angoitensina", "angiotensina").ok).toBe(true);
    expect(checkGap("angotesina", "angiotensina").ok).toBe(false);
    expect(checkGap("sodo", "sodio").ok).toBe(false);
  });
  it("nunca perdona cifras ni unidades", () => {
    expect(checkGap("50 mg", "500 mg").ok).toBe(false);
    expect(checkGap("500 ug", "500 mg").ok).toBe(false);
    expect(checkGap("vitamina1", "vitamina").ok).toBe(false);
  });
  it("otra palabra del curso es una confusión, no una errata", () => {
    const known = vocabulary(["La hipercalemia y la hipercalcemia", "receptor"]);
    expect(checkGap("hipercalemia", "hipercalcemia", known).ok).toBe(false);
    expect(checkGap("receptor", "receptors", known).ok).toBe(true);
  });
  it("en cifras vale coma o punto decimal, pero no perder el signo", () => {
    expect(checkGap("0,5 mg", "0.5 mg")).toEqual({ ok: true, spelling: false });
    expect(checkGap("-70 mV", "−70 mV").ok).toBe(true);
    expect(checkGap("70 mV", "-70 mV").ok).toBe(false);
  });
  it("vacío o con palabras de más no vale", () => {
    expect(checkGap(" ", "sodio").ok).toBe(false);
    expect(checkGap("el sodio", "sodio").ok).toBe(false);
  });
});

it("oneTypo", () => {
  expect(oneTypo("abc", "abc")).toBe(false);
  expect(oneTypo("abc", "abcd")).toBe(true);
  expect(oneTypo("abdc", "abcd")).toBe(true);
  expect(oneTypo("abxy", "abcd")).toBe(false);
});
