import { describe, expect, it } from "vitest";
import { DOMAINS } from "./core/methodology";
import { studyRoutine } from "./routine";

const TABS = ["material", "plan", "flashcards", "progreso", "simulacro", "ejercicios"];

describe("studyRoutine", () => {
  it.each(DOMAINS)("%s: pasos cortos que llevan a secciones que existen", (d) => {
    const steps = studyRoutine(d);
    expect(steps.length).toBeGreaterThanOrEqual(3);
    for (const s of steps) {
      expect(TABS).toContain(s.tab);
      expect(s.minutes).toBeGreaterThan(0);
    }
  });
  it("cada materia tiene su propia rutina, y un dominio desconocido usa la general", () => {
    expect(new Set(DOMAINS.map((d) => JSON.stringify(studyRoutine(d)))).size).toBe(DOMAINS.length);
    expect(studyRoutine("astrologia")).toEqual(studyRoutine("general"));
  });
  it("en matemática se empieza resolviendo y en medicina repasando", () => {
    expect(studyRoutine("matematica")[0].tab).toBe("ejercicios");
    expect(studyRoutine("medicina_salud")[0].tab).toBe("flashcards");
  });
});
