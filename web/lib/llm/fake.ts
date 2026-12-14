import type { JsonRequest, JsonResponse, LlmClient } from "./types";

/**
 * Modelo simulado para tests y desarrollo sin API key. Responde con lo que devuelva
 * `respond` y cuenta tokens de forma aproximada (4 caracteres ≈ 1 token).
 */
export class FakeLlm implements LlmClient {
  readonly calls: JsonRequest[] = [];
  constructor(
    private readonly respond: (req: JsonRequest, callIndex: number) => unknown | Promise<unknown>,
    private readonly model = "fake-model",
  ) {}

  async completeJson(req: JsonRequest): Promise<JsonResponse> {
    this.calls.push(req);
    const data = await this.respond(req, this.calls.length - 1);
    return {
      data,
      usage: {
        purpose: req.purpose,
        model: this.model,
        input_tokens: Math.ceil((req.system.length + req.user.length) / 4),
        output_tokens: Math.ceil(JSON.stringify(data ?? null).length / 4),
      },
    };
  }
}
