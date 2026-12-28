import { describe, expect, it } from "vitest";
import { createUploadSchema } from "./schemas";

describe("createUploadSchema", () => {
  const base = { file_name: "tema1.pdf", bytes: 1000, kind: "apuntes" };

  it("exige kind (REQ-012)", () => {
    expect(createUploadSchema.safeParse({ file_name: "a.pdf", bytes: 1 }).success).toBe(false);
  });

  it("exige la declaración en libros y exámenes (REQ-030)", () => {
    expect(createUploadSchema.safeParse({ ...base, kind: "libro" }).success).toBe(false);
    expect(createUploadSchema.safeParse({ ...base, kind: "examen", rights_accepted: true }).success).toBe(true);
    expect(createUploadSchema.safeParse(base).success).toBe(true);
  });

  it("quita marcas de dirección que disfrazan la extensión", () => {
    expect(createUploadSchema.parse({ ...base, file_name: "tarea\u202Efdp.exe" }).file_name).toBe("tareafdp.exe");
    expect(createUploadSchema.safeParse({ ...base, file_name: "\u200B" }).success).toBe(false);
  });

  it("rechaza nombres con rutas o caracteres de control", () => {
    expect(createUploadSchema.safeParse({ ...base, file_name: "../x.pdf" }).success).toBe(false);
    expect(createUploadSchema.safeParse({ ...base, file_name: "a\u0000.pdf" }).success).toBe(false);
  });
});
