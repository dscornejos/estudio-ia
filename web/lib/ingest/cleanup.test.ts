import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { cleanupStaging } from "./cleanup";

/** Base sin filas que limpiar; solo devuelve objetos huérfanos. */
function fakeDb(orphans: Record<string, string[]>) {
  const removed: string[] = [];
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "lt", "limit"]) q[m] = () => q;
  q.then = (f: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(f);
  const db = {
    from: () => q,
    rpc: async (_fn: string, a: { p_bucket: string }) => ({ data: orphans[a.p_bucket] ?? [], error: null }),
    storage: { from: (b: string) => ({ remove: async (ks: string[]) => (removed.push(...ks.map((k) => `${b}:${k}`)), { error: null }) }) },
  };
  return { db: db as unknown as SupabaseClient, removed };
}

describe("cleanupStaging", () => {
  it("borra los objetos huérfanos de cada bucket", async () => {
    const { db, removed } = fakeDb({ "material-staging": ["a/1"], material: ["b/2", "b/3"], laminas: ["c/4"] });
    expect(await cleanupStaging(db)).toBe(4);
    expect(removed).toEqual(["material-staging:a/1", "material:b/2", "material:b/3", "laminas:c/4"]);
  });

  it("sin nada que limpiar no llama al almacenamiento", async () => {
    const { db, removed } = fakeDb({});
    expect(await cleanupStaging(db)).toBe(0);
    expect(removed).toEqual([]);
  });
});
