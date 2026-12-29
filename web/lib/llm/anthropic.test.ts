import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { AnthropicLlm } from "./anthropic";
import type { JsonRequest } from "./types";

const req: JsonRequest = {
  purpose: "generate",
  role: "generation",
  system: "sys",
  user: "usr",
  schema: { type: "object" },
  effort: "medium",
};

const ok = (text: string, stop = "end_turn") => ({
  stop_reason: stop,
  content: [{ type: "thinking", thinking: "" }, { type: "text", text }],
  usage: { input_tokens: 10, output_tokens: 5 },
});

function fakeClient(resp: unknown) {
  const beta = vi.fn(async () => (resp instanceof Error ? Promise.reject(resp) : resp));
  const plain = vi.fn(async () => (resp instanceof Error ? Promise.reject(resp) : resp));
  const client = { messages: { create: plain }, beta: { messages: { create: beta } } } as unknown as Pick<
    Anthropic,
    "messages" | "beta"
  >;
  return { client, beta, plain };
}

const roles = { generation: "claude-opus-5-5", planning: "claude-opus-5-5" };

describe("AnthropicLlm", () => {
  it("usa el modelo del rol, structured outputs y fallback del servidor", async () => {
    const { client, beta } = fakeClient(ok('{"items":[]}'));
    const res = await new AnthropicLlm({ client, roles }).completeJson(req);
    expect(res).toEqual({
      data: { items: [] },
      usage: { purpose: "generate", model: "claude-opus-5-5", input_tokens: 10, output_tokens: 5 },
    });
    expect(beta).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "claude-opus-5-5",
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium", format: { type: "json_schema", schema: { type: "object" } } },
      }),
    );
  });

  it("las imágenes van delante del texto", async () => {
    const { client, beta } = fakeClient(ok("{}"));
    await new AnthropicLlm({ client, roles }).completeJson({ ...req, images: [{ mime: "image/jpeg", base64: "AA" }] });
    const [{ messages }] = beta.mock.calls[0] as unknown as [{ messages: { content: unknown }[] }];
    expect(messages[0].content).toEqual([{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AA" } }, { type: "text", text: "usr" }]);
  });

  it("Haiku va por la API estable, sin fallback", async () => {
    const { client, plain, beta } = fakeClient(ok("{}"));
    await new AnthropicLlm({ client, roles: { ...roles, generation: "claude-haiku-5-5" } }).completeJson(req);
    expect(plain).toHaveBeenCalledOnce();
    expect(beta).not.toHaveBeenCalled();
  });

  it.each([
    [ok("{}", "refusal"), "llm_refusal"],
    [ok("{}", "max_tokens"), "llm_truncated"],
    [ok("no es json"), "llm_bad_output"],
  ])("traduce respuestas no utilizables a errores estables", async (resp, code) => {
    const { client } = fakeClient(resp);
    await expect(new AnthropicLlm({ client, roles }).completeJson(req)).rejects.toMatchObject({ code });
  });

  it("registra el modelo que sirvió y suma los intentos del fallback", async () => {
    const resp = {
      ...ok("{}"),
      model: "claude-opus-4-8",
      usage: {
        input_tokens: 10,
        output_tokens: 5,
        iterations: [
          { type: "message", input_tokens: 10, output_tokens: 1 },
          { type: "fallback_message", input_tokens: 10, output_tokens: 5 },
        ],
      },
    };
    const { client } = fakeClient(resp);
    const res = await new AnthropicLlm({ client, roles }).completeJson(req);
    expect(res.usage).toMatchObject({ model: "claude-opus-4-8", input_tokens: 20, output_tokens: 6 });
  });

  it("un refusal lleva sus tokens para el tope", async () => {
    const { client } = fakeClient(ok("{}", "refusal"));
    const err = await new AnthropicLlm({ client, roles }).completeJson(req).catch((e) => e);
    expect(err.usage).toMatchObject({ input_tokens: 10, output_tokens: 5 });
  });

  it("Haiku 4.5 no recibe effort", async () => {
    const { client, plain } = fakeClient(ok("{}"));
    await new AnthropicLlm({ client, roles: { ...roles, generation: "claude-haiku-4-5" } }).completeJson(req);
    expect(plain).toHaveBeenCalledWith(expect.objectContaining({ output_config: { format: expect.any(Object) } }));
  });

  it("un 400 es error del bloque, no fatal", async () => {
    const e = new Anthropic.BadRequestError(400, { type: "error" }, "prompt is too long", new Headers());
    const { client } = fakeClient(e);
    const err = await new AnthropicLlm({ client, roles }).completeJson(req).catch((x) => x);
    expect(err).toMatchObject({ code: "llm_bad_request", httpStatus: 422 });
  });

  it("los errores no incluyen el prompt", async () => {
    const { client } = fakeClient(new Anthropic.APIConnectionError({ message: "boom usr sys" }));
    const err = await new AnthropicLlm({ client, roles }).completeJson(req).catch((e) => e);
    expect(err.code).toBe("llm_unavailable");
    expect(err.message).not.toMatch(/usr|sys|boom/);
  });
});
