import { beforeEach, describe, expect, it, vi } from "vitest";

const ME = "11111111-1111-4111-8111-111111111111";
const state = vi.hoisted(() => ({ sub: null as string | null, down: false, rpc: { data: null as unknown, error: null as null | { code: string } }, calls: [] as { fn: string; args: unknown }[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (fn: string, args: unknown) => {
      state.calls.push({ fn, args });
      return state.rpc;
    },
    from: (table: string) => ({
      select: () => (table === "study_preferences" ? { maybeSingle: async () => ({ data: null }) } : { gte: async () => ({ count: 4, error: null }) }),
    }),
  }),
  authUnavailable: async () => state.down,
  currentUser: async () => (state.sub ? { id: state.sub, email: null } : null),
}));

import { dayKey } from "@/lib/study/today";
import { GET } from "../../offline/route";
import { POST } from "./route";

const one = { id: "aaaaaaaa-0000-4000-8000-000000000001", card_id: "bbbbbbbb-0000-4000-8000-000000000001", grade: 3, age_s: 12.5 };
const call = (body: unknown) => POST(new Request("http://x/api", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  state.sub = ME;
  state.down = false;
  state.rpc = { data: [], error: null };
  state.calls = [];
});

describe("POST /api/reviews/sync", () => {
  it("sin sesión 401; sesión de otra cuenta 409, sin tocar la base", async () => {
    expect((await call({ user_id: "22222222-2222-4222-8222-222222222222", reviews: [one] })).status).toBe(409);
    state.sub = null;
    expect((await call({ user_id: ME, reviews: [one] })).status).toBe(401);
    expect(state.calls).toHaveLength(0);
  });

  it("datos inválidos 422", async () => {
    const bad = [[], Array(51).fill(one), [{ ...one, grade: 5 }], [{ ...one, age_s: -1 }], [{ ...one, id: "x" }], [{ ...one, reviewed_at: "2030-01-01" }]];
    for (const reviews of bad) expect((await call({ user_id: ME, reviews })).status).toBe(422);
    expect(state.calls).toHaveLength(0);
  });

  it("guarda el lote y devuelve el resultado de cada una", async () => {
    state.rpc.data = [{ id: one.id, status: "guardada", interval_days: 2, reason: "a_tiempo" }];
    const res = await call({ user_id: ME, reviews: [one] });
    expect(await res.json()).toEqual({ results: state.rpc.data });
    expect(state.calls).toEqual([{ fn: "record_reviews", args: { p_reviews: [one] } }]);
  });
});

describe("GET /api/offline", () => {
  it("solo entrega las tarjetas a la cuenta que lo activó y no se guarda en cachés", async () => {
    expect((await GET(new Request("http://x/api/offline?user_id=otra"))).status).toBe(409);
    const res = await GET(new Request(`http://x/api/offline?user_id=${ME}`));
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ decks: [], pace: { daily: 30, day: dayKey(new Date()), done: 4 } });
    state.sub = null;
    expect((await GET(new Request(`http://x/api/offline?user_id=${ME}`))).status).toBe(401);
  });

  it("si Auth no contesta es 503, no 401: el dispositivo no debe borrar nada", async () => {
    state.sub = null;
    state.down = true;
    expect((await GET(new Request(`http://x/api/offline?user_id=${ME}`))).status).toBe(503);
    expect((await call({ user_id: ME, reviews: [one] })).status).toBe(503);
  });

  it("check solo confirma la cuenta, sin bajar tarjetas", async () => {
    expect((await GET(new Request(`http://x/api/offline?check=1&user_id=${ME}`))).status).toBe(204);
    expect((await GET(new Request("http://x/api/offline?check=1&user_id=otra"))).status).toBe(409);
    expect(state.calls).toHaveLength(0);
  });
});
