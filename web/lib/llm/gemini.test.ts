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
});
