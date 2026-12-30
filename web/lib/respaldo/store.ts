import { del, get, list, put } from "@vercel/blob";
import { BackupError } from "./format";

export type StoredBlob = { name: string; size: number };

/** Donde quedan los respaldos. En la nube, un almacén privado aparte de Supabase; en las pruebas, una carpeta. */
export interface BackupStore {
  list(prefix: string): Promise<StoredBlob[]>;
  read(name: string): Promise<Buffer>;
  write(name: string, data: Buffer): Promise<void>;
  remove(names: string[]): Promise<void>;
}

/** Almacén privado de Vercel. Sin token usa la identidad de la propia app (BLOB_STORE_ID). */
export function blobStore(token?: string): BackupStore {
  const auth = token ? { token } : {};
  return named({
    async list(prefix) {
      const out: StoredBlob[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix, cursor, limit: 1000, ...auth });
        out.push(...page.blobs.map((b) => ({ name: b.pathname, size: b.size })));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return out;
    },
    async read(name) {
      const r = await get(name, { access: "private", useCache: false, ...auth });
      if (r?.statusCode !== 200) throw new BackupError("no_esta");
      return Buffer.from(await new Response(r.stream).arrayBuffer());
    },
    async write(name, data) {
      await put(name, data, {
        access: "private",
        contentType: "application/octet-stream",
        allowOverwrite: true,
        multipart: data.length > 50_000_000,
        ...auth,
      });
    },
    async remove(names) {
      for (let i = 0; i < names.length; i += 100) await del(names.slice(i, i + 100), auth);
    },
  });
}

/** Un fallo del almacén se registra con su código, sin el texto del proveedor (trae direcciones). */
function named(store: BackupStore): BackupStore {
  const wrap = <A extends unknown[], T>(f: (...a: A) => Promise<T>) => (...a: A) =>
    f(...a).catch((e: unknown): never => {
      throw e instanceof BackupError ? e : new BackupError("almacen");
    });
  return { list: wrap(store.list), read: wrap(store.read), write: wrap(store.write), remove: wrap(store.remove) };
}
