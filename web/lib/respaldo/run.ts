import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BackupError, BASE_PREFIX, countRows, fileBlob, FILES_PREFIX, INDEX_PREFIX, open, packBase, seal, stamp, stampDate, storedFiles, unpackBase,
  type Keys, type StoredFile,
} from "./format";
import type { BackupStore, StoredBlob } from "./store";

const HOUR = 3_600_000;
/** La tarea diaria no cae siempre a la misma hora; menos de esto cuenta como «ya se hizo hoy». */
const FRESH_MS = 20 * HOUR;
/** La spec promete que lo borrado desaparece de las copias en 35 días (REQ-042). */
export const KEEP_DAYS = 30;
/** El plan gratuito corta el acceso 30 días si se pasa de 1 GB: se para antes. */
const MAX_BYTES = 900_000_000;
const KEEP_MIN = 3;

export type BackupResult = { base: "hecho" | "ya_estaba" | "en_curso"; uploaded: number; pending: number };
export type Deps = { db: SupabaseClient; store: BackupStore; keys: Keys; now?: () => number; stopAt?: number };

/**
 * Un respaldo: primero la base (lo más valioso) y después los archivos que falten. Los archivos no
 * cambian, así que cada uno se sube una vez. Si se acaba el tiempo, otra llamada sigue donde quedó.
 */
export async function runBackup(deps: Deps): Promise<BackupResult> {
  const { db, store, keys, now = Date.now } = deps;
  const last = await latestRun(db);
  let base: BackupResult["base"] = "ya_estaba";
  let runId = last?.id ?? null;
  let files: StoredFile[];

  if (last && now() - Date.parse(last.finished_at) < FRESH_MS) {
    files = await latestFiles(store, keys);
  } else {
    const { data, error } = await db.rpc("backup_snapshot");
    if (error) throw new BackupError("copia_base");
    if (!data) return { base: "en_curso", uploaded: 0, pending: 0 };
    runId = data as string;
    try {
      files = await saveBase(deps, runId);
    } catch (e) {
      await finish(db, runId, { status: "error", error_code: codeOf(e) });
      throw e;
    }
    base = "hecho";
  }

  const existing = await store.list("");
  await prune(store, existing, files, deps);
  const sync = await syncFiles(deps, files, existing);
  const { error } = await db.from("backup_runs").update({ files_pending: sync.pending, error_code: sync.error }).eq("id", runId!);
  if (error) throw new BackupError("registro");
  return { base, uploaded: sync.uploaded, pending: sync.pending };
}

const codeOf = (e: unknown) => (e instanceof BackupError ? e.code : "inesperado");

async function latestRun(db: SupabaseClient) {
  const { data, error } = await db
    .from("backup_runs").select("id, finished_at").eq("status", "hecho").order("finished_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new BackupError("registro");
  return data as { id: string; finished_at: string } | null;
}

async function finish(db: SupabaseClient, id: string, fields: Record<string, unknown>) {
  await db.from("backup_parts").delete().eq("run_id", id);
  const { error } = await db.from("backup_runs").update({ finished_at: new Date().toISOString(), ...fields }).eq("id", id);
  if (error) throw new BackupError("registro");
}

async function saveBase({ db, store, keys, now = Date.now }: Deps, runId: string): Promise<StoredFile[]> {
  const run = await db.from("backup_runs").select("row_count").eq("id", runId).single();
  if (run.error) throw new BackupError("registro");
  const parts: string[] = [];
  for (;;) {
    const { data, error } = await db.from("backup_parts").select("body").eq("run_id", runId).eq("n", parts.length + 1).maybeSingle();
    if (error) throw new BackupError("lectura_base");
    if (!data) break;
    parts.push(data.body as string);
  }
  const name = `${BASE_PREFIX}${stamp(new Date(now()))}`;
  const sealed = seal(packBase(parts), name, keys);
  await store.write(name, sealed);

  // Se vuelve a leer de donde quedó: un respaldo que no se puede abrir no cuenta como hecho.
  const back = await store.read(name);
  if (!hash(back).equals(hash(sealed))) throw new BackupError("no_coincide");
  const tables = unpackBase(open(back, name, keys));
  if (countRows(tables) !== Number(run.data.row_count)) throw new BackupError("faltan_filas");

  const files = storedFiles(tables);
  await store.write(INDEX_PREFIX + name.slice(BASE_PREFIX.length), Buffer.from(files.map((f) => fileBlob(f, keys)).join("\n")));
  await finish(db, runId, { status: "hecho", bytes: sealed.length });
  return files;
}
const hash = (b: Buffer) => createHash("sha256").update(b).digest();

async function latestFiles(store: BackupStore, keys: Keys): Promise<StoredFile[]> {
  const name = (await store.list(BASE_PREFIX)).map((b) => b.name).sort().at(-1);
  if (!name) throw new BackupError("no_esta");
  return storedFiles(unpackBase(open(await store.read(name), name, keys)));
}

/** Borra las copias de la base vencidas y los archivos que ya no aparecen en ninguna copia que quede. */
async function prune(store: BackupStore, existing: StoredBlob[], files: StoredFile[], { keys, now = Date.now }: Deps) {
  const bases = existing.filter((b) => b.name.startsWith(BASE_PREFIX)).sort((a, b) => (a.name < b.name ? 1 : -1));
  const limit = now() - KEEP_DAYS * 24 * HOUR;
  // Las más recientes se quedan aunque estén vencidas: si los respaldos dejaron de hacerse, son lo único que hay.
  const old = bases.slice(KEEP_MIN).filter((b) => (stampDate(b.name)?.getTime() ?? Infinity) < limit);
  const gone = new Set(old.flatMap((b) => [b.name, INDEX_PREFIX + b.name.slice(BASE_PREFIX.length)]));

  const current = new Set(files.map((f) => fileBlob(f, keys)));
  const unused = existing.filter((b) => b.name.startsWith(FILES_PREFIX) && !current.has(b.name));
  if (unused.length) {
    const kept = existing.filter((b) => b.name.startsWith(INDEX_PREFIX) && !gone.has(b.name));
    // Una copia sin índice (se cortó justo antes de escribirlo) podría necesitar cualquiera: no se borra nada.
    const complete = bases.every((b) => gone.has(b.name) || kept.some((i) => i.name.slice(INDEX_PREFIX.length) === b.name.slice(BASE_PREFIX.length)));
    if (complete) {
      const needed = new Set<string>();
      for (const i of kept) for (const n of (await store.read(i.name)).toString().split("\n")) needed.add(n);
      for (const b of unused) if (!needed.has(b.name)) gone.add(b.name);
    }
  }
  if (gone.size) await store.remove([...gone]);
  for (let i = existing.length - 1; i >= 0; i--) if (gone.has(existing[i].name)) existing.splice(i, 1);
}

async function syncFiles({ db, store, keys, now = Date.now, stopAt = Infinity }: Deps, files: StoredFile[], existing: StoredBlob[]) {
  const have = new Set(existing.map((b) => b.name));
  const todo = files.filter((f) => !have.has(fileBlob(f, keys)));
  let used = existing.reduce((n, b) => n + b.size, 0);
  let uploaded = 0;
  let deleted = 0;
  let error: string | null = null;
  for (const f of todo) {
    if (now() >= stopAt) break;
    if (used + (f.size ?? 0) > MAX_BYTES) {
      error = "sin_espacio";
      continue;
    }
    const { data, error: e } = await db.storage.from(f.bucket).download(f.name);
    if (e || !data) {
      // Borrado después de la copia de la base: ya no hay nada que guardar. Otro fallo se reintenta mañana.
      const { data: there } = await db.storage.from(f.bucket).exists(f.name);
      if (there === false) deleted++;
      else error = "descarga";
      continue;
    }
    const name = fileBlob(f, keys);
    const sealed = seal(Buffer.from(await data.arrayBuffer()), name, keys);
    await store.write(name, sealed);
    used += sealed.length;
    uploaded++;
  }
  return { uploaded, pending: todo.length - uploaded - deleted, error };
}
