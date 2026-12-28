import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ row: {} as Record<string, unknown>, rpc: [] as unknown[][], rpcError: null as null | { code: string } }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.row, error: null }) }) }) }),
    rpc: async (...a: unknown[]) => {
      state.rpc.push(a);
      return { error: state.rpcError };
    },
  }),
  currentUser: async () => ({ id: "u", email: null }),
}));

import { GET, PATCH } from "./route";

const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const ctx = { params: Promise.resolve({ id: ID }) };
const patch = (body: unknown) => PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify(body) }), ctx);

beforeEach(() => {
  state.rpc = [];
  state.rpcError = null;
});

describe("/api/jobs/{id}", () => {
  it("resume_at solo mientras espera de verdad tras un fallo", async () => {
    const later = new Date(Date.now() + 3_600_000).toISOString();
    const at = async (row: object) => {
      state.row = { id: ID, kind: "flashcards", progress: 1, result: null, ...row };
      return (await (await GET(new Request("http://x"), ctx)).json()).resume_at;
    };
    expect(await at({ status: "pendiente", last_error_code: "llm_quota_day", run_after: later })).toBe(later);
    expect(await at({ status: "pendiente", last_error_code: "llm_quota_day", run_after: new Date(0).toISOString() })).toBeNull();
    expect(await at({ status: "pendiente", last_error_code: null, run_after: later })).toBeNull();
    expect(await at({ status: "en_curso", last_error_code: "llm_quota_day", run_after: later })).toBeNull();
  });

  it("cancela y reintenta con su función; lo demás es 422 y lo ajeno 404", async () => {
    expect((await patch({ action: "cancel" })).status).toBe(204);
    expect((await patch({ action: "resume" })).status).toBe(204);
    expect(state.rpc).toEqual([["cancel_generation", { p_job_id: ID }], ["resume_generation", { p_job_id: ID }]]);
    expect((await patch({ action: "borrar" })).status).toBe(422);
    state.rpcError = { code: "EI404" };
    expect((await patch({ action: "cancel" })).status).toBe(404);
  });
});
