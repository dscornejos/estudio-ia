import { describe, expect, it } from "vitest";
import { stageOf } from "./course-stage";

describe("stageOf", () => {
  it("sin archivos ni tarjetas, el curso está vacío", () => expect(stageOf([], 0)).toBe("vacio"));
  it("con un archivo listo se puede estudiar, aunque otro siga en cola o falle", () => {
    expect(stageOf(["listo", "procesando", "error"], 0)).toBe("listo");
  });
  it("con tarjetas propias se puede estudiar sin material", () => {
    expect(stageOf([], 3)).toBe("listo");
    expect(stageOf(["error"], 1)).toBe("listo");
  });
  it("mientras algo se procesa, está leyendo", () => {
    for (const s of ["pendiente", "recibido", "procesando"]) expect(stageOf(["error", s], 0)).toBe("leyendo");
  });
  it("si ningún archivo sirvió, pide otro", () => expect(stageOf(["error", "cuarentena", "bloqueado"], 0)).toBe("fallido"));
});
