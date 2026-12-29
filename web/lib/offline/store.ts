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

function idbStore(db: IDBDatabase, lost: () => void): Store {
  // transaction() lanza si la base se cerró (memoria baja, segundo plano en el móvil): la próxima vez se reabre.
  const begin = (box: Box, mode: IDBTransactionMode) => {
    try {
      return db.transaction(box, mode);
    } catch (e) {
      lost();
      throw e;
    }
  };
  const write = async (box: Box, work: (s: IDBObjectStore) => void) => {
    const tx = begin(box, "readwrite");
    work(tx.objectStore(box));
    return done(tx);
  };
  return {
    all: async <T>(box: Box) => {
      const r = begin(box, "readonly").objectStore(box).getAll();
      return new Promise<T[]>((resolve, reject) => {
        r.onsuccess = () => resolve(r.result as T[]);
        r.onerror = () => reject(r.error);
      });
    },
    update: (box, id, change) =>
      write(box, (s) => {
        const r = s.get(id);
        r.onsuccess = () => {
          const next = change(r.result);
          if (next) s.put(next);
        };
      }),
    remove: (box, ids) => write(box, (s) => ids.forEach((id) => s.delete(id))),
    clear: (box) => write(box, (s) => void s.clear()),
  };
}

let disk: Promise<Store | null> | null = null;
let memory: Store | null = null;
const forget = () => {
  disk = null;
};

function open(): Promise<Store | null> {
  return new Promise((resolve) => {
    try {
      const r = indexedDB.open("estudiora", 1);
      r.onupgradeneeded = () => {
        for (const box of ["ajustes", "mazos", "respuestas"]) r.result.createObjectStore(box, { keyPath: "id" });
      };
      r.onsuccess = () => {
        // El navegador puede cerrar la base (falta de espacio, borrar datos del sitio): se vuelve a abrir.
        r.result.onclose = forget;
        r.result.onversionchange = () => {
          r.result.close();
          forget();
        };
        resolve(idbStore(r.result, forget));
      };
      r.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const openDisk = () => (disk ??= open());

export async function deviceStore(): Promise<Store> {
  return memory ?? (await openDisk()) ?? continueInMemory();
}

/** Si el dispositivo deja de aceptar escrituras (sin espacio), se sigue en memoria. Lo ya guardado no se toca. */
export function continueInMemory(): Store {
  return (memory ??= memoryStore());
}

/** Lo que se guarda ahora se pierde al cerrar la página. */
export const isVolatile = () => memory !== null;

/** Para borrar: el disco siempre, también cuando se está trabajando en memoria. */
export async function everyStore(): Promise<Store[]> {
  const d = await openDisk();
  return [d, memory].filter((s) => s !== null);
}
