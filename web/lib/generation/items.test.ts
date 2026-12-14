import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { itemJson } = await import("./items");

const row = {
  id: "i1",
  course_id: "c1",
  topic_id: null,
  type: "mcq",
  format: "text",
  origin: "ai",
  body: { front: "¿Qué órgano filtra la sangre?", back: "Riñón", options: ["Riñón", "Hígado"], solution_steps: ["paso"] },
  source_chunk_id: "ch1",
  source_upload_id: "u1",
  source_page: 3,
  source_quote: "El riñón filtra la sangre",
  source_deleted: false,
  blocked: false,
  created_at: "2026-12-14T00:00:00Z",
};

describe("itemJson", () => {
  it("en un simulacro sin entregar oculta respuesta, pasos y cita completa", () => {
    const j = itemJson(row, new Map([["u1", "apuntes.pdf"]]), { hideAnswer: true });
    expect(j.back).toBeNull();
    expect(j.solution_steps).toEqual([]);
    expect(j.source).toBeNull();
    expect(j.options).toEqual(["Riñón", "Hígado"]);
  });

  it("fuera del simulacro muestra la cita con archivo y página", () => {
    const j = itemJson(row, new Map([["u1", "apuntes.pdf"]]));
    expect(j.source).toMatchObject({ upload_id: "u1", file_name: "apuntes.pdf", page: 3, quote: "El riñón filtra la sangre" });
  });
});
