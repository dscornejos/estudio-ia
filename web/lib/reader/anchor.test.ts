import { describe, expect, it } from "vitest";
import { anchor, clozeCard, fromCodePoints, hardBreaks, locateQuote, readable, sentences, slices, snap, suggestQuestion, toCodePoints, tutorDraft } from "./anchor";
import { highlightHref, readerHref, readHash } from "./link";

const at = (t: string, s: { start: number; end: number } | null) => s && t.slice(s.start, s.end);

describe("posiciones", () => {
  it("convierte entre UTF-16 y caracteres Unicode", () => {
    const t = "Sea 𝑓 continua";
    const i = t.indexOf("continua");
    expect(toCodePoints(t, i)).toBe(i - 1);
    expect(fromCodePoints(t, i - 1)).toBe(i);
    expect(fromCodePoints(t, 999)).toBe(t.length);
  });
  it("completa palabras y quita espacios", () => {
    const t = "El corazón late fuerte.";
    expect(at(t, snap(t, { start: 5, end: 13 }))).toBe("corazón late");
    expect(at(t, snap(t, { start: 2, end: 11 }))).toBe("corazón");
    expect(snap(t, { start: 2, end: 3 })).toBeNull();
    expect(at(t, snap(t, { start: 11, end: 999 }))).toBe("late fuerte.");
  });
  it("no parte un carácter doble", () => {
    const t = "a 𝑓 b";
    expect(at(t, snap(t, { start: 3, end: 4 }))).toBe("𝑓");
  });
});

describe("locateQuote", () => {
  const t = "Introducción.\nEl corazón tiene cuatro cavi-\ndades: dos aurículas\ny dos ventrículos. Fin.";
  it("encuentra la cita a través de cortes de línea, guiones y signos", () => {
    expect(at(t, locateQuote(t, "el corazón tiene cuatro cavidades, dos aurículas y dos ventrículos"))).toBe(
      "El corazón tiene cuatro cavi-\ndades: dos aurículas\ny dos ventrículos",
    );
  });
  it("tolera tildes descompuestas y prefiere palabras completas", () => {
    expect(at(t, locateQuote(t, "el corazo\u0301n"))).toBe("El corazón");
    expect(at("la sal salada", locateQuote("la salada sal", "sal"))).toBeTruthy();
    expect(locateQuote("salada y sal", "sal")).toEqual({ start: 9, end: 12 });
  });
  it("null si no está o está vacía", () => {
    expect(locateQuote(t, "la nefrona filtra")).toBeNull();
    expect(locateQuote(t, " ¿? ")).toBeNull();
  });
  it("reubica un subrayado si el texto cambió", () => {
    const h = { start_at: 0, end_at: 10, quote: "El corazón" };
    expect(at(t, anchor(t, h))).toBe("El corazón");
    expect(anchor("Otro texto", h)).toBeNull();
  });
});

describe("mostrar", () => {
  const pdf = "La sangre circula por el cuerpo y lleva\noxígeno a todos los tejidos del ser hu-\nmano. Regresa al corazón por las venas\ncavas.\nOtro párrafo que empieza aquí mismo y\nsigue.\n1. Primer punto";
  it("une los renglones de un PDF y conserva párrafos y listas", () => {
    const b = hardBreaks(pdf, true);
    const kept = [...b].map((i) => pdf.slice(Math.max(0, i - 6), i));
    expect(kept).toEqual(["cavas.", "sigue."]);
    expect(hardBreaks(pdf, false).size).toBe(6);
  });
  it("divide en oraciones sin huecos ni cortes en abreviaturas", () => {
    const t = "El Dr. Ruiz lo describe (Fig. 2). ¿Por qué? Mide 3.5 cm. Fin";
    const s = sentences(t, new Set());
    expect(s.map((x) => t.slice(x.start, x.end))).toEqual(["El Dr. Ruiz lo describe (Fig. 2). ", "¿Por qué? ", "Mide 3.5 cm. ", "Fin"]);
    expect(sentences("", new Set())).toEqual([]);
    expect(sentences(pdf, hardBreaks(pdf, true)).map((x) => pdf.slice(x.start, x.end)).join("")).toBe(pdf);
  });
  it("corta en los límites de los tramos", () => {
    expect(slices(0, 10, [{ start: 2, end: 5 }, { start: 4, end: 20 }])).toEqual([{ start: 0, end: 2 }, { start: 2, end: 4 }, { start: 4, end: 5 }, { start: 5, end: 10 }]);
  });
  it("limpia cortes de renglón", () => expect(readable("cavi-\ndades del\n corazón")).toBe("cavidades del corazón"));
});

describe("tarjetas", () => {
  const q = "La nefrona es la unidad funcional del riñón.";
  it("hace huecos y junta los seguidos", () => {
    expect(clozeCard(q, new Set([1]))).toEqual({ front: "La _____ es la unidad funcional del riñón.", back: "nefrona" });
    expect(clozeCard(q, new Set([1, 4, 5]))).toEqual({ front: "La _____ es la _____ del riñón.", back: "nefrona; unidad funcional" });
    expect(clozeCard(q, new Set([6, 7]))).toEqual({ front: "La nefrona es la unidad funcional _____.", back: "del riñón" });
  });
  it("propone la pregunta solo si el fragmento define algo", () => {
    expect(suggestQuestion(q)).toBe("¿Qué es la nefrona?");
    expect(suggestQuestion("Los ribosomas son orgánulos sin membrana")).toBe("¿Qué son los ribosomas?");
    expect(suggestQuestion("ADN es una molécula")).toBe("¿Qué es ADN?");
    expect(suggestQuestion("Regresa al corazón por las venas")).toBe("");
  });
});

describe("tutor y enlaces", () => {
  it("el borrador respeta el tope", () => {
    const d = tutorDraft({ quote: "x".repeat(1500), note: "no sé por qué", page: 3 }, "a.pdf", 600);
    expect(d.length).toBeLessThanOrEqual(600);
    expect(d).toContain("página 3");
    expect(d).toContain("Mi nota: no sé por qué");
  });
  it("la cita viaja en el fragmento y vuelve igual", () => {
    const href = readerHref("c", "u", 4, "50 % & «más» + 1");
    expect(href.split("#")[0]).toBe("/estudio/c/archivos/u?page=4");
    expect(readHash(`#${href.split("#")[1]}`).cita).toBe("50 % & «más» + 1");
    expect(readHash(new URL(highlightHref("c", "u", 1, "abc"), "http://x").hash).sub).toBe("abc");
    expect(readerHref("c", "u", 4)).toBe("/estudio/c/archivos/u?page=4");
  });
});
