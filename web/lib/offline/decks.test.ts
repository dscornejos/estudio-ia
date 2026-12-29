import { describe, expect, it } from "vitest";
import { deckSummary, device, download, dueDecks, markAnswered, turnOff, turnOn, verify, wipeDecks } from "./decks";
import { enqueue, pending } from "./outbox";
import { dayKey } from "@/lib/study/today";
import { memoryStore } from "./store";

const ANA = "ana";
const BETO = "beto";
const now = Date.now();
const card = (id: string, inDays: number) => ({ id, front: "f", back: "b", topic: null, file: null, page: null, due_at: new Date(now + inDays * 86_400_000).toISOString(), interval_days: 1, ease: 2.5, reps: 1, fresh: false });
const decks = [{ id: "c1", name: "Anatomía", cards: [card("hoy", -1), card("luego", 3)] }];
const ok = (async () => Response.json({ decks })) as typeof fetch;
const status = (n: number) => (async () => new Response("{}", { status: n })) as typeof fetch;

describe("tarjetas en el dispositivo", () => {
  it("guarda y ofrece solo lo que toca", async () => {
    const s = memoryStore();
    expect(await dueDecks(s)).toBeNull();
    expect(await turnOn(ANA, s, ok)).toBe("ok");
    expect((await dueDecks(s, now))!.decks[0].cards.map((c) => c.id)).toEqual(["hoy"]);
    expect((await dueDecks(s, now + 4 * 86_400_000))!.decks[0].cards).toHaveLength(2);
  });

  it("los repasos van antes que las nuevas", async () => {
    const s = memoryStore();
    const mixed = [{ id: "c1", name: "A", cards: [{ ...card("nueva", -30), fresh: true }, card("repaso", -1)] }];
    await turnOn(ANA, s, (async () => Response.json({ decks: mixed })) as typeof fetch);
    expect((await dueDecks(s, now))!.decks[0].cards.map((c) => c.id)).toEqual(["repaso", "nueva"]);
  });

  it("las nuevas entran al ritmo de la meta, contando lo repasado hoy", async () => {
    const s = memoryStore();
    const many = [{ id: "c1", name: "A", cards: [card("r1", -1), card("r2", -1), ...Array.from({ length: 50 }, (_, i) => ({ ...card(`n${i}`, -5), fresh: true }))] }];
    const pace = { daily: 10, day: dayKey(new Date(now)), done: 3 };
    await turnOn(ANA, s, (async () => Response.json({ decks: many, pace })) as typeof fetch);
    const today = async (at = now) => (await dueDecks(s, at))!.decks[0].today;
    expect(await today()).toBe(7);
    await markAnswered("c1", "r1", "good", s, now);
    expect(await today()).toBe(6);
    await markAnswered("c1", "r2", "good", s, now);
    for (let i = 0; i < 5; i++) await markAnswered("c1", `n${i}`, "good", s, now);
    // Meta cumplida: quedan nuevas para adelantar, pero ninguna toca hoy.
    expect(await today()).toBe(0);
    expect((await dueDecks(s, now))!.decks[0].cards).toHaveLength(45);
    // Al día siguiente, sin haber tenido conexión, vuelve a haber cupo.
    expect(await today(now + 86_400_000)).toBe(10);
  });

  it("lo respondido deja de tocar en la copia", async () => {
    const s = memoryStore();
    await turnOn(ANA, s, ok);
    await markAnswered("c1", "hoy", "good", s, now);
    expect((await dueDecks(s, now + 60_000))!.decks[0].cards).toHaveLength(0);
    await markAnswered("otro", "x", "good", s, now);
    expect((await deckSummary(s)).cards).toBe(2);
  });

  it("cerrar sesión borra las tarjetas y deja las respuestas por enviar", async () => {
    const s = memoryStore();
    await turnOn(ANA, s, ok);
    await enqueue({ userId: ANA, courseId: "c1", cardId: "hoy", grade: 3 }, s);
    await wipeDecks(s);
    expect((await deckSummary(s)).cards).toBe(0);
    expect(await pending(ANA, s)).toHaveLength(1);
    expect((await device(s))!.on).toBe(true);
  });

  it("sesión caducada o de otra cuenta: borra lo guardado; sin red lo conserva", async () => {
    for (const [code, result, left] of [[401, "sesion", 0], [409, "otra-cuenta", 0], [500, "sin-red", 2]] as const) {
      const s = memoryStore();
      await turnOn(ANA, s, ok);
      expect(await download(ANA, s, status(code))).toBe(result);
      expect((await deckSummary(s)).cards).toBe(left);
    }
  });

  it("si se cierra sesión o se apaga mientras baja, no escribe", async () => {
    for (const stop of [wipeDecks, turnOff]) {
      const s = memoryStore();
      await turnOn(ANA, s, ok);
      const slow = (async () => {
        await stop(s);
        return Response.json({ decks });
      }) as typeof fetch;
      await download(ANA, s, slow);
      expect((await deckSummary(s)).cards).toBe(0);
    }
  });

  it("si se responde mientras baja, no pisa la copia con una anterior", async () => {
    const s = memoryStore();
    await turnOn(ANA, s, ok);
    const slow = (async () => {
      await markAnswered("c1", "hoy", "good", s, now);
      return Response.json({ decks });
    }) as typeof fetch;
    expect(await download(ANA, s, slow)).toBe("cambio");
    expect((await dueDecks(s, now + 60_000))!.decks[0].cards).toHaveLength(0);
  });

  it("al abrir con otra cuenta o sin sesión se borran, aunque haya respuestas pendientes", async () => {
    for (const [code, left] of [[409, 0], [401, 0], [503, 2], [204, 2]] as const) {
      const s = memoryStore();
      await turnOn(ANA, s, ok);
      await enqueue({ userId: ANA, courseId: "c1", cardId: "hoy", grade: 3 }, s);
      const res = (async () => new Response(null, { status: code })) as typeof fetch;
      expect(await verify(ANA, s, res)).toBe(left > 0);
      expect((await deckSummary(s)).cards).toBe(left);
      expect(await pending(ANA, s)).toHaveLength(1);
    }
  });

  it("con respuestas pendientes no reemplaza la copia", async () => {
    const s = memoryStore();
    await turnOn(ANA, s, ok);
    await enqueue({ userId: ANA, courseId: "c1", cardId: "hoy", grade: 3 }, s);
    expect(await download(ANA, s, ok)).toBe("pendientes");
  });

  it("activarlo con otra cuenta quita lo de la anterior", async () => {
    const s = memoryStore();
    await turnOn(ANA, s, ok);
    await turnOn(BETO, s, status(500));
    expect(await dueDecks(s)).toMatchObject({ userId: BETO, decks: [] });
    expect((await deckSummary(s)).cards).toBe(0);
  });
});
