import { describe, expect, it } from "vitest";
import { runIngestJob, type IngestPort, type UploadRow } from "./pipeline";
import { makePdf, MZ_EXE } from "./test-fixtures";
import { MAX_ACCOUNT_TEXT, MAX_FILE_TEXT, type Chunk, type PageText } from "./types";

const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

/** Puerto en memoria: base y dos buckets. */
function memoryPort(file: Uint8Array | null, over: Partial<UploadRow> = {}) {
  const upload: UploadRow = {
    id: "u1", owner_id: "o1", course_id: "c1", object_key: "o1/u1", file_name: "tema.pdf",
    bytes: file?.byteLength ?? 10, status: "recibido", ...over,
  };
  const state = {
    uploads: new Map<string, UploadRow & Record<string, unknown>>([[upload.id, { ...upload }]]),
    staging: new Map<string, Uint8Array>(file ? [[upload.object_key, file]] : []),
    material: new Map<string, Uint8Array>(),
    texts: [] as PageText[],
    chunks: [] as Chunk[],
    job: {} as Record<string, unknown>,
    accountText: 0,
    otherHashes: new Set<string>(),
    deleteDuringProcessing: false,
  };
  const port: IngestPort = {
    getUpload: async (id) => state.uploads.get(id) ?? null,
    updateUpload: async (id, patch) => {
      const u = state.uploads.get(id);
      if (u) Object.assign(u, patch);
    },
    downloadStaging: async (k) => state.staging.get(k) ?? null,
    removeStaging: async (k) => void state.staging.delete(k),
    promote: async (k) => {
      state.material.set(k, state.staging.get(k)!);
      state.staging.delete(k);
      if (state.deleteDuringProcessing) state.uploads.delete(upload.id);
    },
    removeMaterial: async (k) => void state.material.delete(k),
    hasDuplicate: async (_o, sha) => state.otherHashes.has(sha),
    textUsed: async () => state.accountText,
    replaceText: async (_u, pages, chunks) => {
      state.texts = pages;
      state.chunks = chunks;
    },
    updateJob: async (_id, patch) => void Object.assign(state.job, patch),
  };
  return { port, state, job: { id: "j1", upload_id: upload.id, attempts: 1 } };
}

describe("runIngestJob", () => {
  it("camino feliz: texto por página, trozos y promoción (test_pipeline_happy_path)", async () => {
    const { port, state, job } = memoryPort(makePdf(["Mitosis y meiosis en células eucariotas.", "Ciclo celular completo con sus fases."]));
    const out = await runIngestJob(port, job);
    expect(out).toMatchObject({ status: "listo", pages: 2, ocrPages: 0 });
    expect(state.uploads.get("u1")).toMatchObject({ status: "listo", mime: "application/pdf", pages: 2 });
    expect(state.uploads.get("u1")!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(state.texts.map((p) => p.page)).toEqual([1, 2]);
    expect(state.chunks[0]).toMatchObject({ pageStart: 1, pageEnd: 2 });
    expect(state.material.has("o1/u1")).toBe(true);
    expect(state.staging.size).toBe(0);
    expect(state.job).toMatchObject({ status: "hecho", progress: 100 });
  }, 30_000);

  it("topes de texto por archivo y por cuenta: se rechaza sin guardar nada", async () => {
    const big = (n: number) => async () => ({ ok: true as const, mime: "text/plain" as const, pages: [{ page: 1, text: "a".repeat(n), needsOcr: false }] });
    const one = memoryPort(new TextEncoder().encode("hola"));
    expect(await runIngestJob(one.port, one.job, { extract: big(MAX_FILE_TEXT + 1) })).toEqual({ status: "error", errorCode: "too_much_text" });
    const full = memoryPort(new TextEncoder().encode("hola"));
    full.state.accountText = MAX_ACCOUNT_TEXT - 5;
    expect(await runIngestJob(full.port, full.job, { extract: big(6) })).toEqual({ status: "error", errorCode: "text_quota" });
    expect(full.state.texts).toEqual([]);
    expect(full.state.staging.size + full.state.material.size).toBe(0);
    const fits = memoryPort(new TextEncoder().encode("hola"));
    fits.state.accountText = MAX_ACCOUNT_TEXT - 5;
    expect(await runIngestJob(fits.port, fits.job, { extract: big(5) })).toMatchObject({ status: "listo" });
    expect(fits.state.uploads.get("u1")).toMatchObject({ text_chars: 5 });
  });

  it("EICAR → cuarentena sin extraer (test_eicar_quarantined)", async () => {
    const { port, state, job } = memoryPort(new TextEncoder().encode(EICAR));
    const out = await runIngestJob(port, job, { extract: async () => { throw new Error("no debía extraer"); } });
    expect(out).toEqual({ status: "cuarentena", errorCode: "malware" });
    expect(state.uploads.get("u1")!.status).toBe("cuarentena");
    expect(state.material.size).toBe(0);
  });

  it("ejecutable renombrado a .pdf → unsupported_type (test_upload_rejects_disguised_exe)", async () => {
    const { port, state, job } = memoryPort(MZ_EXE);
    const out = await runIngestJob(port, job);
    expect(out).toEqual({ status: "error", errorCode: "unsupported_type" });
    expect(state.staging.size + state.material.size).toBe(0);
  }, 30_000);

  it("archivo real mayor que lo declarado → size_mismatch (no se salta la cuota)", async () => {
    const { port, state, job } = memoryPort(makePdf(["x"]), { bytes: 5 });
    expect(await runIngestJob(port, job)).toEqual({ status: "error", errorCode: "size_mismatch" });
    expect(state.staging.size).toBe(0);
  });

  it("mismo archivo dos veces en la misma cuenta → duplicate (REQ-015)", async () => {
    const pdf = makePdf(["repetido"]);
    const { port, state, job } = memoryPort(pdf);
    const { createHash } = await import("node:crypto");
    state.otherHashes.add(createHash("sha256").update(pdf).digest("hex"));
    expect(await runIngestJob(port, job)).toEqual({ status: "error", errorCode: "duplicate" });
  });

  it("sin archivo en staging → missing_file", async () => {
    const { port, job } = memoryPort(null);
    expect(await runIngestJob(port, job)).toEqual({ status: "error", errorCode: "missing_file" });
  });

  it("archivo borrado durante el proceso → no deja objeto huérfano", async () => {
    const { port, state, job } = memoryPort(makePdf(["borrar"]));
    state.deleteDuringProcessing = true;
    expect(await runIngestJob(port, job)).toEqual({ status: "omitido" });
    expect(state.material.size).toBe(0);
  }, 30_000);

  it("antivirus obligatorio caído → reintento con espera, sin procesar", async () => {
    const { port, state, job } = memoryPort(makePdf(["x"]));
    const out = await runIngestJob(port, job, { scan: { required: true } });
    expect(out).toEqual({ status: "reintento", errorCode: "scanner_unavailable" });
    expect(state.job).toMatchObject({ status: "pendiente", last_error_code: "scanner_unavailable" });
    expect(state.uploads.get("u1")!.status).toBe("procesando");
  });

  it("tras 5 intentos → error retry_exhausted", async () => {
    const { port, state } = memoryPort(makePdf(["x"]));
    const out = await runIngestJob(port, { id: "j1", upload_id: "u1", attempts: 5 }, { scan: { required: true } });
    expect(out).toEqual({ status: "error", errorCode: "retry_exhausted" });
    expect(state.uploads.get("u1")!.status).toBe("error");
  });

  it("quita del texto lo que Postgres no admite: U+0000 y medios emoji", async () => {
    const { port, state, job } = memoryPort(makePdf(["x"]));
    const out = await runIngestJob(port, job, {
      extract: async () => ({ ok: true, mime: "application/pdf", pages: [{ page: 1, text: "Hola\u0000 mundo\ud83d con texto suficiente", needsOcr: false }] }),
    });
    expect(out.status).toBe("listo");
    expect(state.texts[0].text).toBe("Hola mundo con texto suficiente");
    expect(state.chunks[0].content).not.toContain("\u0000");
  });

  it("archivo ya procesado o borrado → omitido", async () => {
    const { port, job } = memoryPort(makePdf(["x"]), { status: "listo" });
    expect(await runIngestJob(port, job)).toEqual({ status: "omitido" });
  });
});
