import { describe, expect, it } from "vitest";
import type { ApiItem } from "@/lib/generation/client";
import { makeGap, splitCase } from "./technique-material";
import { isAvailable, TECHNIQUES, techniquesFor } from "./techniques";

const item = (over: Partial<ApiItem>): ApiItem => ({
  id: "1", type: "flashcard", format: "", front: "", back: "", options: [], solution_steps: [], option_notes: [], difficulty: null, blocked: false, source: null, ...over,
});
const quoted = (quote: string, back: string) =>
  item({ back, source: { chunk_id: null, upload_id: "u", file_name: "a.pdf", page: 1, quote } });

describe("splitCase", () => {
  const mcq = { type: "mcq", format: "caso_clinico", options: ["a", "b"], back: "a" };
  it("separa la pregunta y reparte la viñeta en hasta cuatro etapas sin perder texto", () => {
    const vignette = "Mujer de 34 años acude por disnea. Refiere fiebre de 38.5 °C desde ayer. Antecedente de asma. PA 90/60 mm Hg. La placa muestra un infiltrado.";
    const r = splitCase(item({ ...mcq, front: `${vignette}\n\n¿Cuál es el diagnóstico más probable?` }))!;
    expect(r.question).toBe("¿Cuál es el diagnóstico más probable?");
    expect(r.stages.length).toBe(4);
    expect(r.stages.join(" ")).toBe(vignette);
  });
  it("no corta en una abreviatura", () => {
    const r = splitCase(item({ ...mcq, front: "Lo refiere el Dr. Pérez por disnea. Toma 5 mg. Tiene asma.\n\n¿Qué harías?" }))!;
    expect(r.stages).toEqual(["Lo refiere el Dr. Pérez por disnea.", "Toma 5 mg. Tiene asma."]);
  });
  it("reconoce la pregunta aunque no haya línea en blanco", () => {
    const r = splitCase(item({ ...mcq, front: "Varón de 60 años con dolor torácico. Tiene diabetes. ¿Qué harías primero?" }))!;
    expect(r.stages).toEqual(["Varón de 60 años con dolor torácico.", "Tiene diabetes."]);
  });
  it("descarta lo que no es un caso o no tiene partes", () => {
    expect(splitCase(item({ ...mcq, format: "opcion_multiple", front: "Uno. Dos.\n\n¿Qué?" }))).toBeNull();
    expect(splitCase(item({ ...mcq, front: "¿Qué fármaco es de primera línea?" }))).toBeNull();
  });
});

describe("makeGap", () => {
  it("borra el tramo de la respuesta que está en la cita, y al juntarlo sale la cita literal", () => {
    const q = "Los IECA inhiben la enzima convertidora de angiotensina y reducen la presión.";
    const g = makeGap(quoted(q, "Inhiben la enzima convertidora"))!;
    expect(g.answer).toBe("enzima convertidora");
    expect(g.before + g.answer + g.after).toBe(q);
  });
  it("no parte una cifra", () => {
    expect(makeGap(quoted("El pH arterial normal es de 7,35 a 7,45 en adultos sanos.", "7.35 a 7.45"))!.answer).toBe("7,35 a 7,45");
    expect(makeGap(quoted("Se administra 0.5 mg de atropina por vía intravenosa.", "0.5 mg"))!.answer).toBe("0.5");
    expect(makeGap(quoted("El bolo inicial es de 1.000 UI por hora en adultos.", "1.000"))!.answer).toBe("1.000");
    expect(makeGap(quoted("El potencial de reposo es de -70 mV en la neurona.", "-70 mV"))!.answer).toBe("-70");
  });
  it("no parte un nombre propio", () => {
    expect(makeGap(quoted("La entrevista de Guayaquil reunió a San Martín y Bolívar en julio de 1822.", "San Martín y Bolívar"))!.answer).toBe("San Martín");
  });
  it("no cruza puntuación ni inventa huecos", () => {
    expect(makeGap(quoted("Causa tos, angioedema y mareo en algunos pacientes.", "tos angioedema"))!.answer).toBe("angioedema");
    expect(makeGap(quoted("La fotosíntesis ocurre en los cloroplastos de la hoja.", "En la mitocondria"))).toBeNull();
    expect(makeGap(quoted("La derivada de $x^2$ es dos veces x siempre.", "dos veces"))).toBeNull();
  });
});

describe("catálogo", () => {
  it("pone primero lo propio de cada materia y nunca un caso clínico en matemática", () => {
    expect(techniquesFor("medicina_salud")[0].id).toBe("caso-por-etapas");
    expect(techniquesFor("matematica")[0].id).toBe("ejemplos-guiados");
    expect(techniquesFor("matematica").map((t) => t.id)).not.toContain("caso-por-etapas");
    expect(techniquesFor(null).length).toBeGreaterThan(4);
  });
  it("exige el material mínimo", () => {
    const none = { cards: 0, questions: 0, stepped: 0, cases: 0, gaps: 0, topics: 0 };
    expect(isAvailable(TECHNIQUES.audio, none)).toBe(false);
    expect(isAvailable(TECHNIQUES.audio, { ...none, cards: 3 })).toBe(true);
  });
});
