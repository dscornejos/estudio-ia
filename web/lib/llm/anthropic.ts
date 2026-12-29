import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { modelRoles, type ModelRoles } from "./models";
import { LlmError, type JsonRequest, type JsonResponse, type LlmClient } from "./types";
import { parseCleanJson, wellFormed } from "../text/invisible";

/** Mínimo que usamos del SDK; permite inyectar un cliente simulado en tests. */
type AnthropicLike = Pick<Anthropic, "messages" | "beta">;

type TokenCount = { input_tokens: number; output_tokens: number };
type ResponseLike = {
  model?: string;
  stop_reason: string | null;
  content: Array<{ type: string; text?: string }>;
  /** Con fallback del servidor, `iterations` lista cada intento (también los declinados). */
  usage: TokenCount & { iterations?: TokenCount[] | null };
};

function totalTokens(u: ResponseLike["usage"]): TokenCount {
  if (u.iterations && u.iterations.length > 0) {
    return u.iterations.reduce(
      (t, i) => ({ input_tokens: t.input_tokens + i.input_tokens, output_tokens: t.output_tokens + i.output_tokens }),
      { input_tokens: 0, output_tokens: 0 },
    );
  }
  return { input_tokens: u.input_tokens, output_tokens: u.output_tokens };
}

/** Haiku 4.5 no acepta output_config.effort; los modelos actuales sí. */
const supportsEffort = (model: string) => !model.startsWith("claude-haiku-4");

/**
 * Claude vía SDK oficial. Credencial: ANTHROPIC_API_KEY (checkServerEnv la exige).
 * Sin logs de contenido (REQ-045): los errores nunca incluyen prompt ni respuesta.
 */
export class AnthropicLlm implements LlmClient {
  private readonly client: AnthropicLike;
  private readonly roles: ModelRoles;

  constructor(opts: { client?: AnthropicLike; roles?: ModelRoles } = {}) {
    this.client = opts.client ?? new Anthropic();
    this.roles = opts.roles ?? modelRoles();
  }

  async completeJson(req: JsonRequest): Promise<JsonResponse> {
    const model = this.roles[req.role];
    const params = {
      model,
      max_tokens: req.maxTokens ?? 16000,
      system: req.system,
      messages: [
        {
          role: "user" as const,
          content: req.images?.length
            ? [...req.images.map((i) => ({ type: "image" as const, source: { type: "base64" as const, media_type: i.mime, data: i.base64 } })), { type: "text" as const, text: wellFormed(req.user) }]
            : wellFormed(req.user),
        },
      ],
      output_config: {
        ...(supportsEffort(model) ? { effort: req.effort } : {}),
        format: { type: "json_schema" as const, schema: req.schema },
      },
    };

    let resp: ResponseLike;
    try {
      if (model.startsWith("claude-haiku")) {
        // Haiku no tiene fallback del lado del servidor.
        resp = (await this.client.messages.create(params)) as ResponseLike;
      } else {
        // Si el modelo rechaza por política, la API reintenta en un modelo de respaldo.
        resp = (await this.client.beta.messages.create({
          ...params,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        })) as ResponseLike;
      }
    } catch (e) {
      throw mapError(e);
    }

    // El modelo que sirvió puede ser el de respaldo; se registra ese.
    const usage = { purpose: req.purpose, model: resp.model ?? model, ...totalTokens(resp.usage) };
    if (resp.stop_reason === "refusal") throw new LlmError("llm_refusal", "El modelo rechazó la solicitud.", usage);
    if (resp.stop_reason === "max_tokens") {
      throw new LlmError("llm_truncated", "Respuesta cortada por max_tokens; reduce el bloque de páginas.", usage);
    }
    const text = resp.content.find((b) => b.type === "text")?.text;
    if (text === undefined) throw new LlmError("llm_bad_output", "Respuesta sin texto.", usage);
    try {
      return { data: parseCleanJson(text), usage };
    } catch {
      throw new LlmError("llm_bad_output", "La respuesta no es JSON válido.", usage);
    }
  }
}

function mapError(e: unknown): LlmError {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return new LlmError("llm_auth", "Credencial del proveedor LLM inválida o ausente.");
  }
  if (e instanceof Anthropic.RateLimitError) {
    return new LlmError("llm_rate_limited", "Límite de uso del proveedor alcanzado; reintenta más tarde.");
  }
  if (e instanceof Anthropic.BadRequestError || e instanceof Anthropic.UnprocessableEntityError) {
    // Afecta a esta petición (p. ej. bloque demasiado largo), no a las demás.
    return new LlmError("llm_bad_request", "El proveedor LLM rechazó la petición.");
  }
  if (e instanceof Anthropic.APIConnectionError) {
    return new LlmError("llm_unavailable", "Sin conexión con el proveedor LLM.");
  }
  if (e instanceof Anthropic.APIError) {
    return new LlmError("llm_unavailable", `Error del proveedor LLM (${e.status ?? "sin estado"}).`);
  }
  return new LlmError("llm_unavailable", "Error inesperado al llamar al proveedor LLM.");
}
