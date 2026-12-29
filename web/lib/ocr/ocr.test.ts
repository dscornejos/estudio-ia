import { describe, expect, it, vi } from "vitest";
import { LlmError, type JsonRequest, type LlmClient } from "../llm/types";
import { runOcrJob, type OcrJob, type OcrPort, type OcrUpload, type SavedGroup } from "./run";
import type { readInSandbox } from "./sandbox";
import { reliable } from "./tesseract";
import type { ChildPage } from "./types";
import { transcribe } from "./vision";

const block = (...lines: [string, number][]) => [{ paragraphs: [{ lines: lines.map(([text, confidence]) => ({ text, confidence })) }] }];

describe("reliable", () => {
  it("quita el ruido y no se fía de la letra a mano", () => {
    expect(reliable(block(["La célula es la unidad básica.\n", 92], ["~ |", 20]))).toBe("La célula es la unidad básica.");
    expect(reliable(block(["Ls cclola c5 1a unided", 45], ["bien leido", 90]))).toBeNull();
    expect(reliable([])).toBeNull();
  });
});

const llmOf = (reply: (r: JsonRequest) => unknown) => {
  const completeJson = vi.fn(async (r: JsonRequest) => ({ data: reply(r), usage: { purpose: r.purpose, model: "m", input_tokens: 1, output_tokens: 1 } }));
  return { llm: { completeJson } as unknown as LlmClient, completeJson };
};
const img = (page: number) => ({ page, jpeg: `j${page}` });

describe("transcribe", () => {
  it("devuelve cada texto a su página, y lo que falta queda ilegible", async () => {
    const { llm, completeJson } = llmOf(() => ({ paginas: [{ n: 2, estado: "blanco", texto: "" }, { n: 1, estado: "leida", texto: " hola " }] }));
    expect(await transcribe(llm, [img(4), img(7), img(9)])).toEqual([{ page: 4, status: "leida", text: "hola" }, { page: 7, status: "blanco" }, { page: 9, status: "ilegible" }]);
    expect(completeJson.mock.calls[0][0]).toMatchObject({ purpose: "ocr", images: [{ mime: "image/jpeg", base64: "j4" }, { base64: "j7" }, { base64: "j9" }] });
  });
  it("si no cabe, parte el grupo; si no hay cuota, lo deja subir", async () => {
    const cut = llmOf((r) => {
      if (r.images!.length > 1) throw new LlmError("llm_truncated", "");
      return { paginas: [{ n: 1, estado: "leida", texto: r.images![0].base64 }] };
    });
    expect(await transcribe(cut.llm, [img(1), img(2)])).toEqual([{ page: 1, status: "leida", text: "j1" }, { page: 2, status: "leida", text: "j2" }]);
    const none = llmOf(() => { throw new LlmError("llm_quota_day", ""); });
    await expect(transcribe(none.llm, [img(1)])).rejects.toMatchObject({ code: "llm_quota_day" });
  });
});

function setup(over: Partial<OcrUpload> = {}, job: Partial<OcrJob> = {}) {
  const upload: OcrUpload = { id: "u", owner_id: "o", object_key: "o/u", status: "listo", ocr_todo: [2, 3, 5], text_chars: 0, ...over };
  const saved: SavedGroup[] = [];
  const log: unknown[] = [];
  const port: OcrPort = {
    getUpload: async () => upload,
    download: async () => new Uint8Array([1]),
    textUsed: async () => 0,
    save: async (_id, g) => (saved.push(g), true),
    start: async (_id, total) => void log.push(["start", total]),
    finish: async () => void log.push(["finish"]),
    requeue: async (_id, attempts, _at, code) => void log.push(["requeue", attempts, code]),
    fail: async (_id, code) => void log.push(["fail", code]),
  };
  return { port, saved, log, job: { id: "j", upload_id: "u", owner_id: "o", attempts: 1, created_at: new Date().toISOString(), ...job } as OcrJob };
}
const reader = (page: (n: number) => ChildPage) => async function* (_f: string, pages: number[]) { for (const n of pages) yield page(n); } as unknown as typeof readInSandbox;
const later = Date.now() + 1e9;

describe("runOcrJob", () => {
  it("guarda lo leído y deja pendientes solo las que no se entienden", async () => {
    const { port, saved, log, job } = setup();
    const read = reader((n) => (n === 3 ? { page: n, status: "ilegible" } : { page: n, status: "leida", text: `página ${n}` }));
    expect(await runOcrJob(port, job, { llm: null, until: later, read })).toEqual({ status: "hecho" });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ from: 0, next: 5, done: [2, 5], progress: 100, pages: [{ page: 2, text: "página 2" }, { page: 5, text: "página 5" }] });
    expect(log).toEqual([["start", 3], ["finish"]]);
  });
  it("al acabarse el tiempo guarda y vuelve a la cola; el siguiente tramo sigue donde quedó", async () => {
    const { port, saved, log, job } = setup();
    const read = reader((n) => ({ page: n, status: "leida", text: `página ${n}` }));
    expect(await runOcrJob(port, job, { llm: null, until: 0, read })).toEqual({ status: "tramo" });
    expect(saved.map((g) => g.next)).toEqual([2]);
    expect(log).toContainEqual(["requeue", 0, null]);
    await runOcrJob(port, { ...job, result: { next: 2, total: 3 } }, { llm: null, until: later, read });
    expect(saved.at(-1)).toMatchObject({ from: 2, next: 5, progress: 100 });
  });
  it("sin cuota de IA hoy se pausa sin gastar intentos; sin clave falla y lo dice", async () => {
    const read = reader((n) => ({ page: n, status: "imagen", jpeg: "x" }));
    const a = setup({}, { params: { engine: "ia" } });
    const { llm } = llmOf(() => { throw new LlmError("llm_quota_day", ""); });
    expect(await runOcrJob(a.port, a.job, { llm, until: later, read })).toEqual({ status: "pausado", errorCode: "llm_quota_day" });
    expect(a.log).toContainEqual(["requeue", 0, "llm_quota_day"]);
    const b = setup({}, { params: { engine: "ia" } });
    expect(await runOcrJob(b.port, b.job, { llm: null, until: later, read })).toEqual({ status: "error", errorCode: "llm_not_configured" });
  });
  it("un archivo borrado se omite, y pasar el tope de texto se rechaza", async () => {
    const gone = setup();
    gone.port.getUpload = async () => null;
    expect(await runOcrJob(gone.port, gone.job, { llm: null, until: later })).toEqual({ status: "omitido" });
    const full = setup({ text_chars: 1e9 });
    const read = reader((n) => ({ page: n, status: "leida", text: "x" }));
    expect(await runOcrJob(full.port, full.job, { llm: null, until: later, read })).toEqual({ status: "error", errorCode: "too_much_text" });
    expect(full.saved).toEqual([]);
  });
});
