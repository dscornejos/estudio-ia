import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sub: "11111111-1111-1111-1111-111111111111" as string | null,
  row: null as unknown,
  updates: [] as unknown[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      update: (v: unknown) => {
        state.updates.push(v);
        return { eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: state.row, error: null }) }) }) };
      },
    }),
  }),
  currentUser: async () => (state.sub ? { id: state.sub, email: null } : null),
}));

import { PATCH } from "./route";

const ITEM = "aaaaaaaa-0000-4000-8000-000000000001";
const call = (body: unknown) => PATCH(new Request("http://x/api", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id: ITEM }) });

beforeEach(() => {
  state.sub = "11111111-1111-1111-1111-111111111111";
  state.row = { id: ITEM, blocked: true };
  state.updates = [];
});

describe("PATCH /api/study-items/{id}", () => {
  it("oculta el ítem", async () => {
    expect((await call({ blocked: true })).status).toBe(200);
    expect(state.updates).toEqual([{ blocked: true }]);
  });
  it("sin sesión → 401; ajeno → 404", async () => {
    state.row = null;
    expect((await call({ blocked: true })).status).toBe(404);
    state.sub = null;
    expect((await call({ blocked: true })).status).toBe(401);
  });
  it("otros campos → 422 sin tocar la base", async () => {
    expect((await call({ blocked: true, body: {} })).status).toBe(422);
    expect((await call({})).status).toBe(422);
    expect(state.updates).toHaveLength(0);
  });
});
