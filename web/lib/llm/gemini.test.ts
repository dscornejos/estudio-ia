import { ApiError, type GoogleGenAI } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import { GeminiLlm } from "./gemini";
import type { JsonRequest } from "./types";

vi.mock("server-only", () => ({}));

const req: JsonRequest = {
  purpose: "generate",
  role: "generation",
  system: "sys",
  user: "usr",
  schema: { type: "object" },
  effort: "medium",
};
const roles = { generation: "gemini-3.5-flash", planning: "gemini-3.5-flash" };

const ok = (text: string, finishReason = "STOP") => ({
  modelVersion: "gemini-3.5-flash",
  candidates: [{ finishReason, content: { parts: [{ text: "pensando", thought: true }, { text }] } }],
  usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 3 },
});

function fakeClient(...resps: unknown[]) {
  let i = 0;
  const generateContent = vi.fn(async () => {
    const r = resps[Math.min(i++, resps.length - 1)];
    if (r instanceof Error) throw r;
    return r;
  });
  return { client: { models: { generateContent } } as unknown as Pick<GoogleGenAI, "models">, generateContent };
}
const noWait = async () => {};

describe("GeminiLlm", () => {
  it("pide JSON con esquema, instrucción de sistema y nivel de razonamiento", async () => {
    const { client, generateContent } = fakeClient(ok('{"items":[]}'));
    const res = await new GeminiLlm({ client, roles, sleep: noWait }).completeJson(req);
    expect(res).toEqual({
      data: { items: [] },
      usage: { purpose: "generate", model: "gemini-3.5-flash", input_tokens: 10, output_tokens: 8 },
    });
    expect(generateContent).toHaveBeenCalledWith({
      model: "gemini-3.5-flash",
      contents: "usr",
      config: {
        systemInstruction: "sys",
        maxOutputTokens: 16000,
        responseMimeType: "application/json",
        responseJsonSchema: { type: "object" },
        thinkingConfig: { thinkingLevel: "MEDIUM" },
      },
    });
  });

  it("las imágenes van delante del texto, en orden", async () => {
    const { client, generateContent } = fakeClient(ok("{}"));
    await new GeminiLlm({ client, roles, sleep: noWait }).completeJson({ ...req, images: [{ mime: "image/jpeg", base64: "AA" }, { mime: "image/jpeg", base64: "BB" }] });
    const sent = JSON.stringify((generateContent.mock.calls[0] as unknown as [{ contents: unknown }])[0].contents);
    expect(sent.indexOf('"AA"')).toBeGreaterThan(0);
    expect(sent.indexOf('"BB"')).toBeGreaterThan(sent.indexOf('"AA"'));
    expect(sent.indexOf('"usr"')).toBeGreaterThan(sent.indexOf('"BB"'));
  });

  it("no envía thinkingLevel a los modelos 2.x", async () => {
    const { client, generateContent } = fakeClient(ok("{}"));
    await new GeminiLlm({ client, roles: { generation: "gemini-2.5-flash", planning: "gemini-2.5-flash" }, sleep: noWait }).completeJson(req);
    expect((generateContent.mock.calls[0] as unknown as [{ config: object }])[0].config).not.toHaveProperty("thinkingConfig");
  });

  it("reintenta un 429 del nivel gratuito y luego responde", async () => {
    const sleep = vi.fn(noWait);
    const { client, generateContent } = fakeClient(new ApiError({ message: "quota", status: 429 }), ok("{}"));
    await new GeminiLlm({ client, roles, sleep }).completeJson(req);
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(10_000);
  });

  it("con la cuota diaria agotada falla al instante, sin reintentar", async () => {
    const sleep = vi.fn(noWait);
    const { client, generateContent } = fakeClient(new ApiError({ message: '{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}', status: 429 }));
    await expect(new GeminiLlm({ client, roles, sleep }).completeJson(req)).rejects.toMatchObject({ code: "llm_quota_day" });
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("tras agotar los reintentos devuelve llm_rate_limited", async () => {
    const { client, generateContent } = fakeClient(new ApiError({ message: "quota", status: 429 }));
    await expect(new GeminiLlm({ client, roles, sleep: noWait }).completeJson(req)).rejects.toMatchObject({ code: "llm_rate_limited" });
    expect(generateContent).toHaveBeenCalledTimes(4);
  });

  it.each([
    [new ApiError({ message: "API key not valid. Please pass a valid API key.", status: 400 }), "llm_auth"],
    [new ApiError({ message: "denied", status: 403 }), "llm_auth"],
    [new ApiError({ message: "schema too complex", status: 400 }), "llm_bad_request"],
    [new ApiError({ message: "boom", status: 500 }), "llm_unavailable"],
    [new TypeError("fetch failed"), "llm_unavailable"],
  ])("mapea errores sin filtrar contenido (%#)", async (err, code) => {
    const { client } = fakeClient(err);
    const p = new GeminiLlm({ client, roles, sleep: noWait }).completeJson(req);
    await expect(p).rejects.toMatchObject({ code });
    await expect(p).rejects.not.toThrow(/usr|sys/);
  });

  it("rechazo, corte y salida inválida conservan el consumo para el tope", async () => {
    for (const [resp, code] of [
      [ok("{}", "SAFETY"), "llm_refusal"],
      [{ ...ok("{}"), promptFeedback: { blockReason: "PROHIBITED_CONTENT" } }, "llm_refusal"],
      [ok('{"a":', "MAX_TOKENS"), "llm_truncated"],
      [ok("no es json"), "llm_bad_output"],
      [ok(""), "llm_bad_output"],
    ] as const) {
      const { client } = fakeClient(resp);
      const err = await new GeminiLlm({ client, roles, sleep: noWait }).completeJson(req).catch((e) => e);
      expect(err).toMatchObject({ code, usage: { input_tokens: 10, output_tokens: 8 } });
    }
  });

  describe("modelo de respaldo", () => {
    const daily = () => new ApiError({ message: '{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}', status: 429 });
    const models = (g: { mock: { calls: unknown[][] } }) => g.mock.calls.map((c) => (c[0] as { model: string }).model);

    it("con la cuota diaria agotada pasa al respaldo y no vuelve a gastar en el agotado hasta que se renueva", async () => {
      let now = new Date("2026-12-28T21:00:00Z");
      const { client, generateContent } = fakeClient(daily(), ok("{}"));
      const llm = new GeminiLlm({ client, roles, fallbacks: ["lite"], sleep: noWait, now: () => now });
      await llm.completeJson(req);
      await llm.completeJson(req);
      expect(models(generateContent)).toEqual(["gemini-3.5-flash", "lite", "lite"]);
      now = new Date("2026-12-29T09:00:00Z");
      await llm.completeJson(req);
      expect(models(generateContent).at(-1)).toBe("gemini-3.5-flash");
    });

    it("si todos agotaron la cuota, el error dice cuándo se renueva", async () => {
      const { client } = fakeClient(daily());
      const llm = new GeminiLlm({ client, roles, fallbacks: ["lite"], sleep: noWait, now: () => new Date("2026-12-28T21:00:00Z") });
      const e = await llm.completeJson(req).catch((x) => x);
      expect(e).toMatchObject({ code: "llm_quota_day" });
      expect(e.retryAt.toISOString()).toBe("2026-12-29T08:10:00.000Z");
    });

    it("con todos agotados, un nuevo intento vuelve a preguntar: la cuota pudo volver antes", async () => {
      const { client, generateContent } = fakeClient(daily(), daily(), ok("{}"));
      const llm = new GeminiLlm({ client, roles, fallbacks: ["lite"], sleep: noWait, now: () => new Date("2026-12-28T21:00:00Z") });
      await llm.completeJson(req).catch(() => {});
      await llm.completeJson(req);
      expect(models(generateContent)).toEqual(["gemini-3.5-flash", "lite", "gemini-3.5-flash"]);
    });

    it("con el modelo saturado prueba el respaldo tras un solo reintento", async () => {
      const busy = new ApiError({ message: "overloaded", status: 503 });
      const { client, generateContent } = fakeClient(busy, busy, ok("{}"));
      await new GeminiLlm({ client, roles, fallbacks: ["lite"], sleep: noWait }).completeJson(req);
      expect(models(generateContent)).toEqual(["gemini-3.5-flash", "gemini-3.5-flash", "lite"]);
    });

    it("una credencial inválida no prueba otros modelos", async () => {
      const { client, generateContent } = fakeClient(new ApiError({ message: "denied", status: 403 }));
      await expect(new GeminiLlm({ client, roles, fallbacks: ["lite"], sleep: noWait }).completeJson(req)).rejects.toMatchObject({ code: "llm_auth" });
      expect(generateContent).toHaveBeenCalledTimes(1);
    });
  });

  it("respeta la espera que pide el proveedor en un 429", async () => {
    const sleep = vi.fn(noWait);
    const { client } = fakeClient(new ApiError({ message: '{"details":[{"retryDelay":"34.2s"}]}', status: 429 }), ok("{}"));
    await new GeminiLlm({ client, roles, sleep }).completeJson(req);
    expect(sleep).toHaveBeenCalledWith(35_000);
  });

  describe("streaming", () => {
    const chunk = (text: string, finishReason?: string) => ({
      modelVersion: "m",
      candidates: [{ finishReason, content: { parts: [{ text }] } }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
    });
    const streamClient = (gen: () => AsyncGenerator<unknown>) =>
      ({ models: { generateContentStream: vi.fn(async () => gen()) } }) as unknown as Pick<GoogleGenAI, "models">;

    it("con onText entrega el texto acumulado y al final el JSON completo", async () => {
      const seen: string[] = [];
      const client = streamClient(async function* () {
        yield chunk('{"items":');
        yield chunk("[]}", "STOP");
      });
      const res = await new GeminiLlm({ client, roles, sleep: noWait }).completeJson({ ...req, onText: (t) => seen.push(t) });
      expect(seen).toEqual(['{"items":', '{"items":[]}']);
      expect(res).toEqual({ data: { items: [] }, usage: { purpose: "generate", model: "m", input_tokens: 10, output_tokens: 5 } });
    });

    it("si se corta a mitad no repite la llamada y conserva el consumo", async () => {
      const client = streamClient(async function* () {
        yield chunk('{"items":[{"a":1},');
        throw new TypeError("terminated");
      });
      const e = await new GeminiLlm({ client, roles, fallbacks: ["lite"], sleep: noWait }).completeJson({ ...req, onText: () => {} }).catch((x) => x);
      expect(e).toMatchObject({ code: "llm_interrupted", usage: { input_tokens: 10, output_tokens: 5 } });
      expect(client.models.generateContentStream).toHaveBeenCalledTimes(1);
    });
  });
});
