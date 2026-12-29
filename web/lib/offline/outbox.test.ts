import { describe, expect, it } from "vitest";
import { enqueue, flush, pending } from "./outbox";
import { memoryStore } from "./store";

const ANA = "11111111-1111-4111-8111-111111111111";
const BETO = "22222222-2222-4222-8222-222222222222";
const base = { userId: ANA, courseId: "c", cardId: "k1", grade: 3 as const };
type Sent = { user_id: string; reviews: { id: string; card_id: string; age_s: number }[] };

/** Servidor falso con la misma promesa que el real: un id repetido no crea otro repaso. */
function server(session = ANA) {
  const rows = new Map<string, string>();
  const calls: Sent[] = [];
  const send = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as Sent;
    calls.push(body);
    if (body.user_id !== session) return new Response("{}", { status: 409 });
    body.reviews.forEach((r) => rows.set(r.id, r.card_id));
    return Response.json({ results: body.reviews.map((r) => ({ id: r.id, status: "guardada", interval_days: 2, reason: "a_tiempo" })) });
  }) as unknown as typeof fetch;
  return { rows, calls, send };
}

describe("cola de respuestas", () => {
  it("envía en orden, vacía la cola y dice qué tarjeta se guardó", async () => {
    const s = memoryStore();
    const srv = server();
    for (const cardId of ["k1", "k2"]) await enqueue({ ...base, cardId }, s);
    const r = await flush(ANA, s, srv.send);
    expect(r).toMatchObject({ left: 0, stop: null });
    expect(r.saved.map((x) => x.cardId)).toEqual(["k1", "k2"]);
    expect(await pending(ANA, s)).toEqual([]);
  });

  it("sin red no pierde nada", async () => {
    const s = memoryStore();
    await enqueue(base, s);
    const r = await flush(ANA, s, (async () => Promise.reject(new TypeError("red"))) as typeof fetch);
    expect(r).toEqual({ saved: [], left: 1, stop: "sin-red" });
    expect(await pending(ANA, s)).toHaveLength(1);
  });

  it("si se pierde la contestación reenvía con el mismo id: un solo repaso", async () => {
    const s = memoryStore();
    const srv = server();
    await enqueue(base, s);
    const lost = (async (...a: Parameters<typeof fetch>) => {
      await srv.send(...a);
      throw new TypeError("corte");
    }) as typeof fetch;
    expect((await flush(ANA, s, lost)).stop).toBe("sin-red");
    expect((await flush(ANA, s, srv.send)).left).toBe(0);
    expect(srv.calls).toHaveLength(2);
    expect(srv.rows.size).toBe(1);
  });

  it("parte en lotes de 40 y manda la antigüedad, no la hora del dispositivo", async () => {
    const s = memoryStore();
    const srv = server();
    const first = await enqueue(base, s);
    await s.update("respuestas", first.id, () => ({ ...first, at: Date.now() - 60_000 }));
    for (let i = 0; i < 44; i++) await enqueue({ ...base, cardId: `x${i}` }, s);
    await flush(ANA, s, srv.send);
    expect(srv.calls.map((c) => c.reviews.length)).toEqual([40, 5]);
    expect(srv.calls[0].reviews[0].age_s).toBeGreaterThanOrEqual(60);
    expect(srv.calls[0].reviews[0].age_s).toBeLessThan(65);
  });

  it("con el reloj atrasado, la respuesta no queda antes de la última descarga", async () => {
    const s = memoryStore();
    const savedAt = Date.now() + 3_600_000;
    await s.update("ajustes", "dispositivo", () => ({ id: "dispositivo", savedAt }));
    expect((await enqueue(base, s)).at).toBe(savedAt);
  });

  it("no manda lo de otra cuenta, y conserva lo propio si la sesión cambió o caducó", async () => {
    const s = memoryStore();
    const srv = server(BETO);
    await enqueue(base, s);
    await enqueue({ ...base, userId: BETO }, s);
    expect((await flush(BETO, s, srv.send)).saved).toHaveLength(1);
    expect((await flush(ANA, s, srv.send)).stop).toBe("otra-cuenta");
    expect((await flush(ANA, s, (async () => new Response("{}", { status: 401 })) as typeof fetch)).stop).toBe("sesion");
    expect(await pending(ANA, s)).toHaveLength(1);
  });

  it("error del servidor o contestación rara: se detiene sin borrar ni repetir sin fin", async () => {
    const s = memoryStore();
    await enqueue(base, s);
    for (const res of [new Response("no", { status: 500 }), Response.json({ results: [] }), Response.json({ results: [{ id: "otro", status: "guardada" }] })]) {
      expect((await flush(ANA, s, (async () => res) as typeof fetch)).stop).toBe("servidor");
    }
    expect(await pending(ANA, s)).toHaveLength(1);
  });

  it("una tarjeta que ya no existe sale de la cola", async () => {
    const s = memoryStore();
    const a = await enqueue(base, s);
    const r = await flush(ANA, s, (async () => Response.json({ results: [{ id: a.id, status: "descartada" }] })) as typeof fetch);
    expect(r).toMatchObject({ left: 0, stop: null });
  });
});
