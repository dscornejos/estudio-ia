import "server-only";
import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { modelRoles, type ModelRoles } from "./models";
import { LlmError, type Effort, type JsonRequest, type JsonResponse, type LlmClient, type LlmUsage } from "./types";

/** Mínimo que usamos del SDK; permite inyectar un cliente simulado en tests. */
type GenAiLike = Pick<GoogleGenAI, "models">;

type ResponseLike = {
  modelVersion?: string;
  promptFeedback?: { blockReason?: string };
  candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
};

/** Motivos de corte que equivalen a que el modelo se negó (sin detalles de contenido). */
const REFUSAL = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "LANGUAGE"]);
/** 429 (cuota del nivel gratuito) y 5xx pasajeros se reintentan dentro de la misma llamada. */
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const REQUEST_TIMEOUT_MS = 180_000;
/** Cuota diaria agotada: se renueva al día siguiente, así que reintentar en segundos solo hace esperar. */
const isDailyQuota = (e: unknown) => e instanceof ApiError && e.status === 429 && /PerDay/i.test(e.message);
const RETRY_DELAYS_MS = [10_000, 30_000, 60_000];

const LEVEL: Record<Effort, ThinkingLevel> = { low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };
/** thinkingLevel existe desde Gemini 3; los 2.x usan thinkingBudget, así que ahí no se envía. */
const supportsThinkingLevel = (model: string) => /^gemini-([3-9]|\d{2})/.test(model);

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Gemini vía SDK oficial (@google/genai). Credencial: GEMINI_API_KEY.
 * Aviso: en el nivel gratuito Google puede usar lo enviado para mejorar sus productos; sirve para
 * desarrollo con material propio, no para material de usuarios (la spec prohíbe entrenar con él).
 * Sin logs de contenido (REQ-045): los errores nunca incluyen prompt ni respuesta.
 */
export class GeminiLlm implements LlmClient {
  private readonly client: GenAiLike;
  private readonly roles: ModelRoles;
  private readonly wait: (ms: number) => Promise<void>;
  private readonly delays: number[];

  constructor(opts: { client?: GenAiLike; roles?: ModelRoles; apiKey?: string; sleep?: (ms: number) => Promise<void>; retryDelaysMs?: number[] } = {}) {
    this.client = opts.client ?? new GoogleGenAI({
      apiKey: opts.apiKey ?? process.env.GEMINI_API_KEY,
      // El SDK reintenta 5 veces por defecto y no corta nunca: los reintentos los lleva solo esta clase.
      httpOptions: { timeout: REQUEST_TIMEOUT_MS, retryOptions: { attempts: 1 } },
    });
    this.roles = opts.roles ?? modelRoles();
    this.wait = opts.sleep ?? sleep;
    this.delays = opts.retryDelaysMs ?? RETRY_DELAYS_MS;
  }

  async completeJson(req: JsonRequest): Promise<JsonResponse> {
    const model = this.roles[req.role];
    const params = {
      model,
      contents: req.user,
      config: {
        systemInstruction: req.system,
        maxOutputTokens: req.maxTokens ?? 16000,
        responseMimeType: "application/json",
        responseJsonSchema: req.schema,
        ...(supportsThinkingLevel(model) ? { thinkingConfig: { thinkingLevel: LEVEL[req.effort] } } : {}),
      },
    };

    let resp: ResponseLike | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        resp = (await this.client.models.generateContent(params)) as ResponseLike;
        break;
      } catch (e) {
        const status = e instanceof ApiError ? e.status : undefined;
        if (status !== undefined && RETRYABLE.has(status) && !isDailyQuota(e) && attempt < this.delays.length) {
          await this.wait(this.delays[attempt]);
          continue;
        }
        throw mapError(e);
      }
    }

    const u = resp.usageMetadata ?? {};
    // Los tokens de razonamiento se facturan como salida: cuentan para el tope mensual.
    const usage: LlmUsage = {
      purpose: req.purpose,
      model: resp.modelVersion || model,
      input_tokens: u.promptTokenCount ?? 0,
      output_tokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
    };
    if (resp.promptFeedback?.blockReason) throw new LlmError("llm_refusal", "El modelo rechazó la solicitud.", usage);
    const cand = resp.candidates?.[0];
    if (cand?.finishReason && REFUSAL.has(cand.finishReason)) throw new LlmError("llm_refusal", "El modelo rechazó la solicitud.", usage);
    if (cand?.finishReason === "MAX_TOKENS") {
      throw new LlmError("llm_truncated", "Respuesta cortada por max_tokens; reduce el bloque de páginas.", usage);
    }
    const text = (cand?.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");
    if (!text) throw new LlmError("llm_bad_output", "Respuesta sin texto.", usage);
    try {
      return { data: JSON.parse(text), usage };
    } catch {
      throw new LlmError("llm_bad_output", "La respuesta no es JSON válido.", usage);
    }
  }
}

function mapError(e: unknown): LlmError {
  if (e instanceof ApiError) {
    // Gemini responde 400 INVALID_ARGUMENT cuando la clave no es válida.
    if (e.status === 401 || e.status === 403 || (e.status === 400 && /api key/i.test(e.message))) return new LlmError("llm_auth", "Credencial del proveedor LLM inválida o ausente.");
    if (isDailyQuota(e)) return new LlmError("llm_quota_day", "Cuota diaria del proveedor agotada.");
    if (e.status === 429) return new LlmError("llm_rate_limited", "Límite de uso del proveedor alcanzado; reintenta más tarde.");
    if (e.status === 400 || e.status === 404 || e.status === 422) {
      // Afecta a esta petición (p. ej. esquema o bloque demasiado grande), no a las demás.
      return new LlmError("llm_bad_request", "El proveedor LLM rechazó la petición.");
    }
    return new LlmError("llm_unavailable", `Error del proveedor LLM (${e.status}).`);
  }
  return new LlmError("llm_unavailable", "Error inesperado al llamar al proveedor LLM.");
}
