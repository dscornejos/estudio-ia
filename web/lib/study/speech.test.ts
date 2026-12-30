import { describe, expect, it } from "vitest";
import { audioQueue, chunkSpeech, detectLang, pickVoice, speakable, texToWords } from "./speech";
import type { TechniqueItem } from "./technique-material";

describe("fórmulas en voz alta", () => {
  it("dice lo sencillo", () => {
    expect(texToWords("x^2 + 1")).toBe("x al cuadrado más 1");
    expect(texToWords("\\frac{a}{b} = 3")).toBe("a sobre b igual a 3");
    expect(texToWords("37^\\circ")).toBe("37 grados");
    expect(texToWords("2ax_0")).toBe("2 ax sub 0");
    expect(texToWords("\\sqrt{x^{2}}")).toBe("raíz de x al cuadrado");
  });
  it("descarta lo que no se entendería", () => {
    expect(texToWords("\\int_0^1 f(x)\\,dx")).toBeNull();
    expect(texToWords("\\begin{pmatrix}1&2\\end{pmatrix}")).toBeNull();
    expect(speakable("Código: ```a=1```", "es")).toBeNull();
  });
  it("mezcla texto y fórmula", () => {
    expect(speakable("La derivada de $x^2$ es $2x$.", "es")).toBe("La derivada de x al cuadrado es 2 x.");
    expect(speakable("The value of $x^2$", "en")).toBeNull();
  });
});

it("detecta el idioma y, ante la duda, español", () => {
  expect(detectLang("What is the function of the ribosome?")).toBe("en");
  expect(detectLang("¿Cuál es la función del ribosoma?")).toBe("es");
  expect(detectLang("Mitosis")).toBe("es");
});

it("elige voz del idioma, latina y local primero", () => {
  const v = (lang: string, localService = true) => ({ lang, localService });
  expect(pickVoice([v("en-US"), v("es_ES"), v("es-MX", false), v("es-MX")], "es")).toEqual(v("es-MX"));
  expect(pickVoice([v("es_ES")], "es")).toEqual(v("es_ES"));
  expect(pickVoice([v("fr-FR")], "es")).toBeNull();
});

it("en iPhone prefiere una voz natural a las robóticas, aunque sean más cercanas", () => {
  const v = (voiceURI: string, lang: string) => ({ voiceURI, lang, localService: true });
  const eddy = v("com.apple.eloquence.es-MX.Eddy", "es-MX");
  const monica = v("com.apple.voice.compact.es-ES.Monica", "es-ES");
  const paulina = v("com.apple.voice.compact.es-MX.Paulina", "es-MX");
  const mejorada = v("com.apple.voice.enhanced.es-ES.Monica", "es-ES");
  expect(pickVoice([eddy, monica], "es")).toBe(monica);
  expect(pickVoice([eddy, monica, paulina], "es")).toBe(paulina);
  expect(pickVoice([eddy, paulina, mejorada], "es")).toBe(mejorada);
  expect(pickVoice([eddy], "es")).toBe(eddy);
});

it("dice los signos sueltos en vez de saltárselos", () => {
  expect(speakable("PaO₂ ↓ y área en m² ≠ 1,73 ± 2", "es")).toBe("PaO₂ disminuye y área en m al cuadrado distinto de 1,73 más menos 2");
  expect(speakable("Heart rate ↑ → output × 2", "en")).toBe("Heart rate increased, output times 2");
});

it("sin red usa la voz instalada, y los iones no son potencias", () => {
  const v = (lang: string, localService: boolean) => ({ lang, localService });
  expect(pickVoice([v("es-US", false), v("es-ES", true)], "es", true)).toEqual(v("es-ES", true));
  expect(pickVoice([v("es-US", false)], "es", true)).toEqual(v("es-US", false));
  expect(speakable("Ca²⁺ y Na⁺", "es")).toBe("Ca dos más y Na más");
});

it("trocea sin perder texto ni pasar del largo", () => {
  const text = `${"Una frase corta que se lee bien. ".repeat(6)}${"palabra ".repeat(40)}${"x".repeat(300)}`.trim();
  const parts = chunkSpeech(text);
  expect(parts.every((p) => p.length > 0 && p.length <= 140)).toBe(true);
  expect(parts.join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
  expect(chunkSpeech("Hola.")).toEqual(["Hola."]);
});

it("ordena por firmeza y cuenta las excluidas", () => {
  const c = (id: string, front: string, interval_days: number) =>
    ({ id, front, back: "sí", type: "flashcard", blocked: false, schedule: { due: false, interval_days, ease: 2.5, last_grade: 3 } }) as unknown as TechniqueItem;
  const r = audioQueue([c("a", "¿Qué es?", 20), c("b", "¿Cuál es?", 1), c("c", "$\\int f$", 1)]);
  expect(r.cards.map((x) => x.item.id)).toEqual(["b", "a"]);
  expect(r.excluded).toBe(1);
});
