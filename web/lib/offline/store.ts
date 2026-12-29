/**
 * Almacén del dispositivo (IndexedDB). Tres cajas:
 * - ajustes: de quién es este dispositivo y si guarda tarjetas para estudiar sin conexión.
 * - mazos: tarjetas para repasar sin conexión. Es material del estudiante: se borra al cerrar sesión.
 * - respuestas: calificaciones por enviar. Solo identificadores y nota, sin contenido: sobreviven al cierre.
 * Si el navegador no deja usar IndexedDB (modo privado antiguo), se guarda en memoria mientras dure la página.
 */
export type Box = "ajustes" | "mazos" | "respuestas";

export interface Store {
  all<T>(box: Box): Promise<T[]>;
  /** Lee y reescribe un registro en una sola operación: dos pestañas no se pisan. null = no guardar nada. */
  update<T extends { id: string }>(box: Box, id: string, change: (current: T | undefined) => T | null): Promise<void>;
  remove(box: Box, ids: string[]): Promise<void>;
  clear(box: Box): Promise<void>;
}

export function memoryStore(): Store {
  const boxes: Record<Box, Map<string, unknown>> = { ajustes: new Map(), mazos: new Map(), respuestas: new Map() };
  return {
    all: async <T>(box: Box) => [...boxes[box].values()] as T[],
    update: async (box, id, change) => {
      const next = change(boxes[box].get(id) as never);
      if (next) boxes[box].set(id, next);
    },
    remove: async (box, ids) => ids.forEach((id) => boxes[box].delete(id)),
    clear: async (box) => boxes[box].clear(),
  };
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });

function idbStore(db: IDBDatabase): Store {
  return {
    all: <T>(box: Box) =>
      new Promise<T[]>((resolve, reject) => {
        const r = db.transaction(box).objectStore(box).getAll();
        r.onsuccess = () => resolve(r.result as T[]);
        r.onerror = () => reject(r.error);
      }),
    update: (box, id, change) => {
      const tx = db.transaction(box, "readwrite");
      const s = tx.objectStore(box);
      const r = s.get(id);
      r.onsuccess = () => {
        const next = change(r.result);
        if (next) s.put(next);
      };
      return done(tx);
    },
    remove: (box, ids) => {
      const tx = db.transaction(box, "readwrite");
      ids.forEach((id) => tx.objectStore(box).delete(id));
      return done(tx);
    },
    clear: (box) => {
      const tx = db.transaction(box, "readwrite");
      tx.objectStore(box).clear();
      return done(tx);
    },
  };
}

function open(): Promise<Store> {
  return new Promise((resolve) => {
    const fallback = () => resolve(memoryStore());
    try {
      const r = indexedDB.open("estudiora", 1);
      r.onupgradeneeded = () => {
        for (const box of ["ajustes", "mazos", "respuestas"]) r.result.createObjectStore(box, { keyPath: "id" });
      };
      r.onsuccess = () => {
        // El navegador puede cerrar la base (falta de espacio, borrar datos del sitio): se vuelve a abrir.
        r.result.onclose = () => (current = null);
        r.result.onversionchange = () => {
          r.result.close();
          current = null;
        };
        resolve(idbStore(r.result));
      };
      r.onerror = fallback;
    } catch {
      fallback();
    }
  });
}

let current: Promise<Store> | null = null;
export const deviceStore = (): Promise<Store> => (current ??= open());

/** Si el dispositivo deja de aceptar escrituras (sin espacio), se sigue en memoria. Lo ya guardado no se toca. */
export function continueInMemory(): Promise<Store> {
  return (current = Promise.resolve(memoryStore()));
}
