import { afterEach, describe, expect, it, vi } from "vitest";

/** IndexedDB mínima: clear, put, get, getAll y delete, con transaction() que puede lanzar o fallar. */
function fakeIdb() {
  const boxes: Record<string, Map<string, { id: string }>> = { ajustes: new Map(), mazos: new Map(), respuestas: new Map() };
  const ctl = { boxes, opens: 0, closed: false, full: false };
  const later = (f?: (() => void) | null) => queueMicrotask(() => f?.());
  const req = (result: unknown) => {
    const r: { result: unknown; onsuccess?: () => void } = { result };
    later(() => r.onsuccess?.());
    return r;
  };
  const db = () => ({
    transaction(box: string, mode: string) {
      if (ctl.closed) throw new DOMException("cerrada", "InvalidStateError");
      const tx: Record<string, unknown> = { error: new Error("sin espacio") };
      const b = boxes[box];
      const fail = ctl.full && mode === "readwrite";
      setTimeout(() => (fail ? (tx.onabort as () => void)?.() : (tx.oncomplete as () => void)?.()));
      tx.objectStore = () => ({ get: (id: string) => req(b.get(id)), getAll: () => req([...b.values()]), put: (v: { id: string }) => !fail && b.set(v.id, v), delete: (id: string) => b.delete(id), clear: () => b.clear() });
      return tx;
    },
  });
  vi.stubGlobal("indexedDB", {
    open: () => {
      ctl.opens++;
      ctl.closed = false;
      return req(db());
    },
  });
  return ctl;
}
const answer = { userId: "ana", courseId: "c", cardId: "k", grade: 3 as const };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("almacén del dispositivo", () => {
  it("si la base se cerró, la reabre y guarda la respuesta en disco", async () => {
    const idb = fakeIdb();
    const { enqueue } = await import("./outbox");
    const { isVolatile } = await import("./store");
    await enqueue(answer);
    idb.closed = true;
    await enqueue(answer);
    expect(idb.boxes.respuestas.size).toBe(2);
    expect(idb.opens).toBe(2);
    expect(isVolatile()).toBe(false);
  });

  it("sin espacio sigue en memoria, lo dice, y cerrar sesión borra también el disco", async () => {
    const idb = fakeIdb();
    const { enqueue, pending } = await import("./outbox");
    const { isVolatile } = await import("./store");
    const { wipeDecks } = await import("./decks");
    idb.boxes.mazos.set("c", { id: "c" });
    await enqueue({ ...answer, cardId: "antes" });
    idb.full = true;
    await enqueue(answer);
    expect(isVolatile()).toBe(true);
    expect((await pending("ana")).map((a) => a.cardId)).toEqual(["k"]);
    idb.full = false;
    await wipeDecks();
    expect(idb.boxes.mazos.size).toBe(0);
    expect(idb.boxes.respuestas.size).toBe(1);
  });
});
