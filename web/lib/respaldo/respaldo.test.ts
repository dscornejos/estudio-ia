import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { folderStore } from "./folder";
import { BASE_PREFIX, fileBlob, FILES_PREFIX, keysFrom, open, packBase, seal, unpackBase } from "./format";
import { backupMessage } from "./message";
import { runBackup } from "./run";
import { backupsEnabled } from "./scheduled";

const keys = keysFrom("ab".repeat(32));
const DAY = 86_400_000;
const T0 = Date.parse("2026-12-30T08:00:00Z");
const line = (t: string, r: string) => `{"r": ${r}, "t": "${t}"}`;

describe("formato", () => {
  it("cifra: el contenido no se lee, y con otra clave, otro nombre o un byte cambiado no se abre", () => {
    const sealed = seal(Buffer.from("sístole ventricular"), "base/a", keys);
    expect(sealed.includes("sístole")).toBe(false);
    expect(open(sealed, "base/a", keys).toString()).toBe("sístole ventricular");
    expect(() => open(sealed, "base/b", keys)).toThrow("clave_o_contenido");
    expect(() => open(sealed, "base/a", keysFrom("cd".repeat(32)))).toThrow("clave_o_contenido");
    sealed[30] ^= 1;
    expect(() => open(sealed, "base/a", keys)).toThrow("clave_o_contenido");
    expect(() => open(Buffer.from("otra cosa"), "base/a", keys)).toThrow("formato_desconocido");
  });

  it("rechaza claves mal formadas", () => {
    for (const k of [undefined, "", "corta", "zz".repeat(32)]) expect(() => keysFrom(k)).toThrow("clave_invalida");
  });

  it("devuelve cada fila tal cual, con números grandes, saltos y texto que imita el formato", () => {
    const rows = ['{"id": 9007199254740993123}', '{"x": "a\\nb 𝑥", "y": "\\"}, \\"t\\": \\"public.b\\"}"}'];
    const got = unpackBase(packBase([line("public.a", rows[0]), `${line("public.a", rows[1])}\n${line("auth.users", "{}")}`]));
    expect(got.get("public.a")).toEqual(rows);
    expect(got.get("auth.users")).toEqual(["{}"]);
  });
});

/** Supabase de mentira: lo justo que usa runBackup. */
function fakeDb(files: Map<string, string>) {
  const state = { runs: [] as Record<string, unknown>[], parts: [] as { run_id: string; n: number; body: string }[], rowCountOff: 0, snapshots: 0, now: T0 };
  const query = (table: string) => {
    let rows: Record<string, unknown>[] = table === "backup_runs" ? state.runs : state.parts;
    let patch: Record<string, unknown> | null = null;
    let erase = false;
    const done = () => {
      if (patch) for (const r of rows) Object.assign(r, patch, "finished_at" in patch ? { finished_at: new Date(state.now).toISOString() } : {});
      if (erase) state.parts = state.parts.filter((p) => !rows.includes(p));
      return { data: rows, error: null };
    };
    const q = {
      select: () => q,
      update: (p: Record<string, unknown>) => ((patch = p), q),
      delete: () => ((erase = true), q),
      eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), q),
      order: () => ((rows = [...rows].reverse()), q),
      limit: () => q,
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      single: async () => ({ data: rows[0], error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(done()).then(ok),
    };
    return q;
  };
  const db = {
    from: query,
    rpc: async () => {
      const id = `run${++state.snapshots}`;
      const lines = [line("public.courses", '{"id": 1}'), ...[...files].map(([name, body]) => line("storage.objects", JSON.stringify({ bucket: "material", name, mime: "application/pdf", size: body.length, version: "v1" })))];
      state.parts.push(...lines.map((body, i) => ({ run_id: id, n: i + 1, body })));
      state.runs.push({ id, status: "en_curso", row_count: lines.length + state.rowCountOff });
      return { data: id, error: null };
    },
    storage: {
      from: () => ({
        download: async (n: string) => (files.has(n) ? { data: new Blob([files.get(n)!]), error: null } : { data: null, error: { message: "x" } }),
        exists: async (n: string) => ({ data: files.has(n) }),
      }),
    },
  } as unknown as SupabaseClient;
  return { db, state };
}

describe("runBackup", () => {
  let dir: string;
  beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "respaldo-"))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const names = async (p: string) => (await folderStore(dir).list(p)).map((b) => b.name);

  it("guarda la base y cada archivo una sola vez, y no repite la base el mismo día", async () => {
    const files = new Map([["ana/uno", "PDF1"], ["ana/dos", "PDF2"]]);
    const { db, state } = fakeDb(files);
    const run = (at: number) => ((state.now = at), runBackup({ db, store: folderStore(dir), keys, now: () => at }));
    expect(await run(T0)).toEqual({ base: "hecho", uploaded: 2, pending: 0 });
    expect(await run(T0 + 3_600_000)).toEqual({ base: "ya_estaba", uploaded: 0, pending: 0 });
    files.set("ana/tres", "PDF3");
    expect(await run(T0 + DAY)).toEqual({ base: "hecho", uploaded: 1, pending: 0 });
    expect(state.parts).toEqual([]);
    expect(await names(BASE_PREFIX)).toHaveLength(2);
    const blob = fileBlob({ bucket: "material", name: "ana/uno", version: "v1" }, keys);
    expect(open(await folderStore(dir).read(blob), blob, keys).toString()).toBe("PDF1");
  });

  it("si se acaba el tiempo, la llamada siguiente sube solo lo que falta", async () => {
    const { db } = fakeDb(new Map([["a/1", "1"], ["a/2", "2"]]));
    const first = await runBackup({ db, store: folderStore(dir), keys, now: () => T0, stopAt: T0 });
    expect(first).toEqual({ base: "hecho", uploaded: 0, pending: 2 });
    const next = await runBackup({ db, store: folderStore(dir), keys, now: () => T0 + 60_000 });
    expect(next).toEqual({ base: "ya_estaba", uploaded: 2, pending: 0 });
  });

  it("si faltan filas, queda como error y no como respaldo hecho", async () => {
    const { db, state } = fakeDb(new Map());
    state.rowCountOff = 1;
    await expect(runBackup({ db, store: folderStore(dir), keys, now: () => T0 })).rejects.toThrow("faltan_filas");
    expect(state.runs[0]).toMatchObject({ status: "error", error_code: "faltan_filas" });
    expect(state.parts).toEqual([]);
  });

  it("lo borrado se conserva 30 días y después desaparece de los respaldos", async () => {
    const files = new Map([["a/1", "1"], ["a/2", "2"]]);
    const { db, state } = fakeDb(files);
    const run = (d: number) => ((state.now = T0 + d * DAY), runBackup({ db, store: folderStore(dir), keys, now: () => T0 + d * DAY }));
    await run(0);
    files.delete("a/2");
    for (let d = 1; d <= 30; d++) await run(d);
    expect(await names(FILES_PREFIX)).toHaveLength(2);
    await run(31);
    expect(await names(FILES_PREFIX)).toEqual([fileBlob({ bucket: "material", name: "a/1", version: "v1" }, keys)]);
    expect((await names(BASE_PREFIX)).length).toBeLessThanOrEqual(32);
  });
});

describe("avisos y activación", () => {
  it("dice cuándo fue el último y avisa si dejó de hacerse", () => {
    const now = new Date("2026-12-30T17:00:00Z");
    expect(backupMessage({ at: "2026-12-30T08:05:00Z", files_pending: 0 }, now)).toMatchObject({ late: false, text: expect.stringMatching(/hoy a las 3:05[^.]*\.?[^.]*\.$/) });
    expect(backupMessage({ at: "2026-12-29T08:05:00Z", files_pending: 2 }, now).text).toMatch(/ayer.*Faltan guardar 2 archivos/);
    expect(backupMessage({ at: "2026-12-26T08:05:00Z", files_pending: 0 }, now)).toMatchObject({ late: true, text: expect.stringMatching(/26 de diciembre/) });
  });

  it("sin almacén o sin clave no se hacen respaldos", () => {
    expect(backupsEnabled({})).toBe(false);
    expect(backupsEnabled({ BACKUP_KEY: "x" })).toBe(false);
    expect(backupsEnabled({ BLOB_STORE_ID: "x" })).toBe(false);
    expect(backupsEnabled({ BACKUP_KEY: "x", BLOB_STORE_ID: "x" })).toBe(true);
  });
});
