import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { extractInSandbox } from "./sandbox";
import { makePdf, MZ_EXE } from "./test-fixtures";
import { DEFAULT_EXTRACT_LIMITS } from "./types";

const dir = mkdtempSync(join(tmpdir(), "ingest-"));
const file = (name: string, data: Uint8Array) => {
  const p = join(dir, name);
  writeFileSync(p, data);
  return p;
};
const L = { ...DEFAULT_EXTRACT_LIMITS, timeoutMs: 60_000 };

describe("extractInSandbox", () => {
  it("caso feliz", async () => {
    const r = await extractInSandbox(file("a.pdf", makePdf(["Texto suficientemente largo de prueba"])), L);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.pages[0].text).toContain("Texto suficientemente");
  }, 70_000);
  it("ejecutable renombrado a .pdf → unsupported_type", async () => {
    expect(await extractInSandbox(file("evil.pdf", MZ_EXE), L)).toEqual({ ok: false, errorCode: "unsupported_type" });
  }, 70_000);
  it("timeout → timeout", async () => {
    const r = await extractInSandbox(file("b.pdf", makePdf(["x".repeat(40)])), { ...L, timeoutMs: 1 });
    expect(r).toEqual({ ok: false, errorCode: "timeout" });
  });
  it("archivo inexistente no cuelga ni filtra contenido", async () => {
    const r = await extractInSandbox(join(dir, "nope.pdf"), L);
    expect(r.ok).toBe(false);
  }, 70_000);
});
