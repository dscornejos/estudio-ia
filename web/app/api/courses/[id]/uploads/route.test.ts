import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ sub: "11111111-1111-1111-1111-111111111111" as string | null, rpcError: null as null | { code: string } }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.sub ? { id: state.sub, email: null } : null }, error: null }) },
    rpc: async () => ({ data: null, error: state.rpcError }),
  }),
  currentUser: async () => (state.sub ? { id: state.sub, email: null } : null),
}));

import { POST } from "./route";

const COURSE = "aaaaaaaa-0000-4000-8000-000000000001";
const call = (body: unknown, id = COURSE) =>
  POST(new Request("http://x/api", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
const ok = { file_name: "tema.pdf", bytes: 1000, kind: "apuntes" };

beforeEach(() => {
  state.sub = "11111111-1111-1111-1111-111111111111";
  state.rpcError = null;
});

describe("POST /api/courses/{id}/uploads", () => {
  it("sin sesión → 401", async () => {
    state.sub = null;
    expect((await call(ok)).status).toBe(401);
  });

  it("id que no es uuid → 404", async () => {
    expect((await call(ok, "../otra")).status).toBe(404);
  });

  it("sin kind → 422 (test_upload_requires_kind)", async () => {
    const res = await call({ file_name: "a.pdf", bytes: 10 });
    expect(res.status).toBe(422);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("libro sin declaración → 422 (REQ-030)", async () => {
    expect((await call({ ...ok, kind: "libro" })).status).toBe(422);
  });

  it("50 MB + 1 byte → 413 antes de reservar (test_upload_size_and_quota)", async () => {
    expect((await call({ ...ok, bytes: 50 * 1024 * 1024 + 1 })).status).toBe(413);
  });

  it("extensión no admitida → 415 antes de reservar; mayúsculas valen", async () => {
    expect((await call({ ...ok, file_name: "programa.exe" })).status).toBe(415);
    state.rpcError = { code: "EI431" };
    expect((await call({ ...ok, file_name: "TEMA.PDF" })).status).toBe(429);
  });

  it("un cuerpo de más de 1 MB se rechaza", async () => {
    expect((await call({ ...ok, relleno: "x".repeat(1024 * 1024) })).status).toBe(422);
  });

  it("cuota llena en la base → 429; materia ajena → 404", async () => {
    state.rpcError = { code: "EI429" };
    expect((await call(ok)).status).toBe(429);
    state.rpcError = { code: "EI404" };
    expect((await call(ok)).status).toBe(404);
  });
});
