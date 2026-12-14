import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sub: "11111111-1111-1111-1111-111111111111" as string | null,
  mockFound: true,
  insertError: null as null | { code: string },
  rpcError: null as null | { code: string },
  rpcCalls: [] as { fn: string; args: unknown }[],
}));
const EXAM = "aaaaaaaa-0000-4000-8000-000000000001";
const ATT = "bbbbbbbb-0000-4000-8000-000000000002";
const ITEM = "cccccccc-0000-4000-8000-000000000003";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  currentUser: async () => (state.sub ? { id: state.sub, email: null } : null),
  createClient: async () => ({
    rpc: async (fn: string, args: unknown) => {
      state.rpcCalls.push({ fn, args });
      if (state.rpcError) return { data: null, error: state.rpcError };
      return { data: { id: ATT, mock_exam_id: EXAM, answers: (args as { p_answers: object }).p_answers, grading: { [ITEM]: { correct: true, points: 2 } }, score: "2.00", max_score: "2.00", started_at: "t", submitted_at: "t2" }, error: null };
    },
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      const self = () => chain;
      Object.assign(chain, {
        select: self,
        eq: self,
        in: async () => ({ data: [{ id: "u1", file_name: "libro.pdf" }] }),
        order: async () => ({
          data: [{ position: 1, points: "2", study_items: { id: ITEM, course_id: "c", topic_id: null, type: "mcq", format: "x", origin: "extraido", body: { front: "¿2+2?", back: "4", options: ["3", "4"], solution_steps: ["suma"] }, source_chunk_id: null, source_upload_id: "u1", source_page: 7, source_quote: "dos más dos", source_deleted: false, blocked: false, created_at: "t" } }],
          error: null,
        }),
        maybeSingle: async () => ({ data: table === "mock_exams" && state.mockFound ? { id: EXAM } : null, error: null }),
        insert: () => ({ select: () => ({ single: async () => (state.insertError ? { data: null, error: state.insertError } : { data: { id: ATT, mock_exam_id: EXAM, started_at: "t" }, error: null }) }) }),
      });
      return chain;
    },
  }),
}));

import { POST } from "../mocks/[id]/attempts/route";
import { PUT } from "./[id]/route";

const post = (id = EXAM) => POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ id }) });
const put = (body: unknown, id = ATT) =>
  PUT(new Request("http://x", { method: "PUT", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  state.sub = "11111111-1111-1111-1111-111111111111";
  state.mockFound = true;
  state.insertError = null;
  state.rpcError = null;
  state.rpcCalls = [];
});

describe("POST /api/mocks/{id}/attempts", () => {
  it("401 sin sesión, 404 con id inválido o simulacro ajeno", async () => {
    state.sub = null;
    expect((await post()).status).toBe(401);
    state.sub = "11111111-1111-1111-1111-111111111111";
    expect((await post("x")).status).toBe(404);
    state.mockFound = false;
    expect((await post()).status).toBe(404);
  });
  it("crea el intento: 201", async () => {
    const res = await post();
    expect(res.status).toBe(201);
    expect((await res.json()).id).toBe(ATT);
  });
});

describe("PUT /api/attempts/{id}", () => {
  it("respuestas mal formadas → 422 sin llamar a la base", async () => {
    expect((await put({ answers: { "no-uuid": "x" } })).status).toBe(422);
    expect((await put({ answers: {}, extra: 1 })).status).toBe(422);
    expect((await put(null)).status).toBe(422);
    expect(state.rpcCalls).toHaveLength(0);
  });
  it("corrige y devuelve respuesta, cita con archivo y página", async () => {
    const res = await put({ answers: { [ITEM]: "4" } });
    expect(res.status).toBe(200);
    expect(state.rpcCalls[0]).toEqual({ fn: "submit_attempt", args: { p_attempt_id: ATT, p_answers: { [ITEM]: "4" } } });
    const body = await res.json();
    expect(body.score).toBe(2);
    expect(body.questions[0]).toMatchObject({ answer: "4", correct: true, points: 2 });
    expect(body.questions[0].item.back).toBe("4");
    expect(body.questions[0].item.source).toMatchObject({ file_name: "libro.pdf", page: 7, quote: "dos más dos" });
  });
  it("ya enviado → 409; no encontrado → 404", async () => {
    state.rpcError = { code: "EI409" };
    expect((await put({ answers: {} })).status).toBe(409);
    state.rpcError = { code: "EI404" };
    expect((await put({ answers: {} })).status).toBe(404);
  });
});
