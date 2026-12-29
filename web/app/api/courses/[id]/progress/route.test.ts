import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sub: "11111111-1111-1111-1111-111111111111" as string | null,
  course: true,
  tables: {} as Record<string, { data: unknown[]; error: null | { code: string } }>,
}));
vi.mock("server-only", () => ({}));

/** Constructor de consultas mínimo: cada método devuelve el mismo objeto "thenable" con los datos de la tabla. */
function query(table: string) {
  const res = () => state.tables[table] ?? { data: [], error: null };
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "not", "order", "limit", "range", "lte", "gte"]) q[m] = () => q;
  q.maybeSingle = async () => (table === "courses" ? { data: state.course ? { id: "c" } : null, error: null } : { data: null, error: null });
  q.then = (f: (v: unknown) => unknown) => Promise.resolve(res()).then(f);
  return q;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: (t: string) => query(t) }),
  currentUser: async () => (state.sub ? { id: state.sub, email: null } : null),
}));

import { GET } from "./route";

const COURSE = "aaaaaaaa-0000-4000-8000-000000000001";
const call = (id = COURSE) => GET(new Request("http://x/api"), { params: Promise.resolve({ id }) });

beforeEach(() => {
  state.sub = "11111111-1111-1111-1111-111111111111";
  state.course = true;
  state.tables = {};
});

describe("GET /api/courses/{id}/progress", () => {
  it("sin sesión → 401; id inválido o materia ajena → 404", async () => {
    expect((await call("x")).status).toBe(404);
    state.course = false;
    expect((await call()).status).toBe(404);
    state.sub = null;
    expect((await call()).status).toBe(401);
  });

  it("materia vacía → 200 con ceros", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.topics).toEqual([]);
    expect(body.totals).toEqual({ cards: 0, mastered: 0, due: 0, waiting: 0 });
    expect(body.upcoming).toHaveLength(7);
    expect(body.mocks).toEqual([]);
  });

  it("combina tarjetas y simulacros corregidos", async () => {
    const T = "bbbbbbbb-0000-4000-8000-000000000002";
    const Q = "cccccccc-0000-4000-8000-000000000003";
    state.tables = {
      card_schedule: { data: [{ topic_id: T, due_at: "2020-01-01T00:00:00Z", interval_days: 30, reps: 4, last_reviewed_at: "2019-12-02T00:00:00Z" }], error: null },
      topics: { data: [{ id: T, name: "Ciclo cardíaco" }], error: null },
      mock_exams: { data: [{ id: "e1", title: "Simulacro 1" }], error: null },
      mock_attempts: {
        data: [{ id: "a1", mock_exam_id: "e1", grading: { [Q]: { correct: false, points: 0 }, x: { correct: null, points: null } }, score: 0, max_score: 1, submitted_at: "2026-12-14T00:00:00Z" }],
        error: null,
      },
      study_items: { data: [{ id: Q, topic_id: T }], error: null },
    };
    const body = await (await call()).json();
    expect(body.topics[0]).toMatchObject({ name: "Ciclo cardíaco", mastered: 1, due: 1, mock_questions: 1, mock_accuracy: 0, domain: 50 });
    expect(body.mocks[0]).toMatchObject({ title: "Simulacro 1", score: 0, max_score: 1 });
  });

  it("error de base → 500 sin detalles", async () => {
    state.tables = { card_schedule: { data: [], error: { code: "XX000" } } };
    const res = await call();
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("XX000");
  });
});
