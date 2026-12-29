import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sub: "11111111-1111-1111-1111-111111111111" as string | null,
  rpc: { data: null as unknown, error: null as null | { code: string } },
  calls: [] as { fn: string; args: unknown }[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (fn: string, args: unknown) => {
      state.calls.push({ fn, args });
      return state.rpc;
    },
  }),
  currentUser: async () => (state.sub ? { id: state.sub, email: null } : null),
}));

import { POST } from "./route";

const ITEM = "aaaaaaaa-0000-4000-8000-000000000001";
const call = (body: unknown, id = ITEM) =>
  POST(new Request("http://x/api", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  state.sub = "11111111-1111-1111-1111-111111111111";
  state.rpc = { data: { due_at: "2026-12-15T10:00:00Z", interval_days: 1, ease: "2.50", reps: 1, reason: "olvido" }, error: null };
  state.calls = [];
});

describe("POST /api/study-items/{id}/reviews", () => {
  it("sin sesión → 401; id inválido → 404", async () => {
    expect((await call({ grade: 3 }, "x")).status).toBe(404);
    state.sub = null;
    expect((await call({ grade: 3 })).status).toBe(401);
  });

  it("nota fuera de 1-4, no entera o campos extra → 422 sin llamar a la base", async () => {
    for (const body of [{ grade: 0 }, { grade: 5 }, { grade: 2.5 }, { grade: "3" }, {}, { grade: 3, due_at: "2030-01-01" }]) {
      expect((await call(body)).status).toBe(422);
    }
    expect(state.calls).toHaveLength(0);
  });

  it("registra con record_review y devuelve la próxima fecha", async () => {
    const res = await call({ grade: 3 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ due_at: "2026-12-15T10:00:00Z", interval_days: 1, ease: 2.5, reps: 1, reason: "olvido" });
    expect(state.calls).toEqual([{ fn: "record_review", args: { p_item_id: ITEM, p_grade: 3 } }]);
  });

  it("tarjeta ajena o inexistente (EI404) → 404; nota inválida en la base (EI422) → 422", async () => {
    state.rpc = { data: null, error: { code: "EI404" } };
    expect((await call({ grade: 3 })).status).toBe(404);
    state.rpc = { data: null, error: { code: "EI422" } };
    expect((await call({ grade: 3 })).status).toBe(422);
  });
});
