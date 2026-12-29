import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({}));
import { fromDbError, readJson } from "./api";

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("fromDbError", () => {
  it.each([
    ["22P05", 422], // nulo en un texto
    ["22003", 422], // número fuera de rango
    ["EI401", 401],
    ["EI423", 409],
    ["22012", 500], // división por cero: es un error nuestro
    ["XX000", 500],
  ])("%s → %i", (code, status) => {
    expect(fromDbError({ code }, "/api/x").status).toBe(status);
  });
});

describe("readJson", () => {
  const read = (body: string) => readJson(new Request("http://x", { method: "POST", body }));
  it("limpia los textos y no lanza con un cuerpo roto", async () => {
    expect(await read('{"name":"Bio\\u0000logía"}')).toEqual({ name: "Biología" });
    expect(await read("{")).toBeUndefined();
  });
});
