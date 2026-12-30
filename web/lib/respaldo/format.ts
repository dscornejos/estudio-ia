/**
 * Formato de los respaldos (design_docs/respaldos.md). Lo usan la app, que los guarda, y
 * scripts/respaldo.ts, que los restaura. Todo sale cifrado de aquí: AES-256-GCM con BACKUP_KEY.
 */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

const MAGIC = Buffer.from("ESTUDIORA1\n");
const IV = 12;
const TAG = 16;

export const BASE_PREFIX = "base/";
export const INDEX_PREFIX = "indice/";
export const FILES_PREFIX = "archivos/";

export type Keys = { cipher: Buffer; names: Buffer };
export type StoredFile = { bucket: string; name: string; mime: string | null; size: number | null; version: string | null };

export class BackupError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** BACKUP_KEY son 64 cifras hexadecimales (32 bytes al azar). */
export function keysFrom(secret: string | undefined): Keys {
  if (!secret || !/^[0-9a-f]{64}$/i.test(secret)) throw new BackupError("clave_invalida");
  const root = Buffer.from(secret, "hex");
  const derive = (use: string) => Buffer.from(hkdfSync("sha256", root, "", `estudiora:${use}`, 32));
  return { cipher: derive("cifrado"), names: derive("nombres") };
}

/** `name` queda sellado con el contenido: un respaldo renombrado o cambiado por otro no se abre. */
export function seal(plain: Buffer, name: string, keys: Keys): Buffer {
  const iv = randomBytes(IV);
  const c = createCipheriv("aes-256-gcm", keys.cipher, iv).setAAD(Buffer.from(name));
  return Buffer.concat([MAGIC, iv, c.update(plain), c.final(), c.getAuthTag()]);
}

export function open(sealed: Buffer, name: string, keys: Keys): Buffer {
  const head = MAGIC.length + IV;
  if (sealed.length < head + TAG || !sealed.subarray(0, MAGIC.length).equals(MAGIC)) throw new BackupError("formato_desconocido");
  const d = createDecipheriv("aes-256-gcm", keys.cipher, sealed.subarray(MAGIC.length, head)).setAAD(Buffer.from(name));
  d.setAuthTag(sealed.subarray(sealed.length - TAG));
  try {
    return Buffer.concat([d.update(sealed.subarray(head, sealed.length - TAG)), d.final()]);
  } catch {
    throw new BackupError("clave_o_contenido");
  }
}

/** Nombre opaco: no revela de quién es ni qué contiene. Si el archivo cambia, cambia el nombre. */
export function fileBlob(f: Pick<StoredFile, "bucket" | "name" | "version">, keys: Keys): string {
  return FILES_PREFIX + createHmac("sha256", keys.names).update(JSON.stringify([f.bucket, f.name, f.version])).digest("hex");
}

/** «2026-12-30T08-00-05Z»: se ordena solo y vale como nombre de archivo en Windows. */
export const stamp = (at: Date) => at.toISOString().slice(0, 19).replaceAll(":", "-") + "Z";
export function stampDate(name: string): Date | null {
  const m = /(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)Z/.exec(name);
  return m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) : null;
}

export const packBase = (parts: string[]) => gzipSync(parts.join("\n"));

/**
 * Filas de un respaldo, por tabla. Cada fila sigue siendo el texto JSON tal como lo escribió Postgres:
 * leerlo y volver a escribirlo en JavaScript cambiaría los números grandes.
 */
export function unpackBase(packed: Buffer): Map<string, string[]> {
  const tables = new Map<string, string[]>();
  const text = gunzipSync(packed);
  for (let from = 0; from < text.length; ) {
    let to = text.indexOf(10, from);
    if (to < 0) to = text.length;
    const line = text.toString("utf8", from, to);
    from = to + 1;
    // jsonb escribe primero la clave "r" y después "t" (mismo largo, orden alfabético).
    const m = /^\{"r": ([\s\S]*), "t": "((?:public|auth|storage)\.\w+)"\}$/.exec(line);
    if (!m) throw new BackupError("fila_ilegible");
    const rows = tables.get(m[2]);
    if (rows) rows.push(m[1]);
    else tables.set(m[2], [m[1]]);
  }
  return tables;
}

export const countRows = (tables: Map<string, string[]>) => [...tables.values()].reduce((n, r) => n + r.length, 0);

export function storedFiles(tables: Map<string, string[]>): StoredFile[] {
  return (tables.get("storage.objects") ?? []).map((r) => JSON.parse(r) as StoredFile);
}
