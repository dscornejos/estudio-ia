import { describe, expect, it } from "vitest";
import { markIdea, recallIdeas, recallTopics } from "./recall";
import type { TechniqueItem } from "./technique-material";

const cardOf = (id: string, front: string, back: string, topic_id = "t", interval_days = 0): TechniqueItem => ({
  id, front, back, topic_id, topic: null, type: "flashcard", format: "", options: [], solution_steps: [], option_notes: [], difficulty: null, blocked: false, source: null, answered: false, error_due: false,
  schedule: { due: true, interval_days, ease: 2.5, last_grade: null },
});

describe("markIdea", () => {
  const idea = { front: "¿Cómo actúan los IECA?", back: "Inhiben la enzima convertidora de angiotensina" };
  it("reconoce la idea con otras formas de la palabra y sin tildes", () => {
    expect(markIdea("los ieca son inhibidores de la ENZIMA convertidora de la angiotensína", idea)).toBe(1);
  });
  it("a medias y ausente", () => {
    expect(markIdea("tiene que ver con una enzima de la angiotensina", idea)).toBe(0.5);
    expect(markIdea("bajan la presión", idea)).toBe(0);
    expect(markIdea("", idea)).toBe(0);
  });
  it("una palabra suelta sin el contexto de la pregunta queda a medias", () => {
    const i = { front: "¿Qué hormona baja la glucosa?", back: "Insulina" };
    expect(markIdea("insulina", i)).toBe(0.5);
    expect(markIdea("la insulina baja la glucosa", i)).toBe(1);
  });
  it("las cifras deben ser iguales", () => {
    expect(markIdea("la dosis es 50 mg", { front: "¿Dosis?", back: "500 mg" })).not.toBe(1);
  });
});

describe("ideas y temas", () => {
  it("quita repetidas y pone primero las menos firmes", () => {
    const items = [cardOf("1", "¿Qué es la mitosis?", "División", "t", 9), cardOf("2", "¿Qué es la mitosis?", "División celular"), cardOf("3", "¿Función del ribosoma?", "Síntesis")];
    expect(recallIdeas(items).map((i) => i.id)).toEqual(["2", "3"]);
  });
  it("ofrece solo temas con tres ideas, flojos primero", () => {
    const three = (t: string) => [cardOf(`${t}1`, "¿Qué es el núcleo?", "a", t), cardOf(`${t}2`, "¿Función del ribosoma?", "b", t), cardOf(`${t}3`, "Etapas de la meiosis", "c", t)];
    const topics = [{ id: "x", name: "X", strength: 0.9 }, { id: "y", name: "Y", strength: null }, { id: "z", name: "Z", strength: 0.2 }, { id: "w", name: "W", strength: 0 }];
    expect(recallTopics(topics, [...three("x"), ...three("y"), ...three("z")]).map((t) => t.id)).toEqual(["z", "y", "x"]);
  });
});
