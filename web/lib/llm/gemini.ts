import "server-only";
import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { fallbackModels, modelRoles, type ModelRoles } from "./models";
import { nextPacificMidnight } from "./quota";
import { LlmError, type Effort, type JsonRequest, type JsonResponse, type LlmClient, type LlmUsage } from "./types";
import { parseCleanJson, wellFormed } from "../text/invisible";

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
/** Margen tras la medianoche del Pacífico: la renovación de la cuota no siempre es puntual. */
const RESET_MARGIN_MS = 10 * 60_000;
/** Una espera más larga que esta no se hace dentro de la llamada. */
const MAX_WAIT_MS = 90_000;

/** Segundos que pide el proveedor en el error (RetryInfo.retryDelay), en ms, o undefined. */
function askedDelay(e: unknown): number | undefined {
  const m = e instanceof ApiError ? /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(e.message) : null;
  return m ? Math.ceil(Number(m[1])) * 1000 : undefined;
}

/** Fallos que otro modelo sí puede resolver: cuota o saturación, no credenciales ni peticiones inválidas. */
const TRY_ANOTHER = new Set(["llm_quota_day", "llm_rate_limited", "llm_unavailable"]);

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
  private readonly fallbacks: string[];
  private readonly now: () => Date;
  /** Modelos sin cuota diaria → cuándo se renueva: mientras quede otro, no se les vuelve a llamar. */
  private readonly exhausted = new Map<string, Date>();

  constructor(
    opts: {
      client?: GenAiLike;
      roles?: ModelRoles;
      fallbacks?: string[];
      apiKey?: string;
      sleep?: (ms: number) => Promise<void>;
      retryDelaysMs?: number[];
      now?: () => Date;
    } = {},
  ) {
    this.client = opts.client ?? new GoogleGenAI({
      apiKey: opts.apiKey ?? process.env.GEMINI_API_KEY,
      // El SDK reintenta 5 veces por defecto y no corta nunca: los reintentos los lleva solo esta clase.
      httpOptions: { timeout: REQUEST_TIMEOUT_MS, retryOptions: { attempts: 1 } },
    });
    this.roles = opts.roles ?? modelRoles();
    this.wait = opts.sleep ?? sleep;
    this.delays = opts.retryDelaysMs ?? RETRY_DELAYS_MS;
    this.fallbacks = opts.fallbacks ?? fallbackModels();
    this.now = opts.now ?? (() => new Date());
  }

  async completeJson(req: JsonRequest): Promise<JsonResponse> {
    const all = [...new Set([this.roles[req.role], ...this.fallbacks])];
    const available = all.filter((m) => (this.exhausted.get(m) ?? this.now()) <= this.now());
    // Con todos agotados se vuelve a preguntar: el rechazo es inmediato y la cuota pudo ampliarse.
    const models = available.length ? available : all;
    let last: LlmError | undefined;
    for (const [i, model] of models.entries()) {
      try {
        // Si queda otro modelo al que pasar, no vale la pena esperar minutos en este.
        const res = await this.call(req, model, i < models.length - 1 ? this.delays.slice(0, 1) : this.delays);
        this.exhausted.delete(model);
        return res;
      } catch (e) {
        if (!(e instanceof LlmError) || !TRY_ANOTHER.has(e.code)) throw e;
        last = e;
        if (e.code === "llm_quota_day") {
          const reset = new Date(nextPacificMidnight(this.now()).getTime() + RESET_MARGIN_MS);
          this.exhausted.set(model, reset);
          last = quotaError(reset);
        }
      }
    }
    throw last ?? new LlmError("llm_unavailable", "Sin modelos disponibles.");
  }

  private async call(req: JsonRequest, model: string, delays: number[]): Promise<JsonResponse> {
    const params = {
      model,
      // wellFormed: un recorte puede dejar medio carácter, que la API rechaza.
      contents: req.images?.length
        ? [{ role: "user", parts: [...req.images.map((i) => ({ inlineData: { mimeType: i.mime, data: i.base64 } })), { text: wellFormed(req.user) }] }]
        : wellFormed(req.user),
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
        resp = req.onText ? await this.stream(params, req, req.onText) : ((await this.client.models.generateContent(params)) as ResponseLike);
        break;
      } catch (e) {
        if (e instanceof LlmError) throw e;
        const status = e instanceof ApiError ? e.status : undefined;
        const wait = askedDelay(e) ?? delays[attempt];
        if (status !== undefined && RETRYABLE.has(status) && !isDailyQuota(e) && attempt < delays.length && wait <= MAX_WAIT_MS) {
          await this.wait(wait);
          continue;
        }
        throw mapError(e);
      }
    }

    const usage = usageOf(resp, req, model);
    if (resp.promptFeedback?.blockReason) throw new LlmError("llm_refusal", "El modelo rechazó la solicitud.", usage);
    const cand = resp.candidates?.[0];
    if (cand?.finishReason && REFUSAL.has(cand.finishReason)) throw new LlmError("llm_refusal", "El modelo rechazó la solicitud.", usage);
    if (cand?.finishReason === "MAX_TOKENS") {
      throw new LlmError("llm_truncated", "Respuesta cortada por max_tokens; reduce el bloque de páginas.", usage);
    }
    const text = textOf(resp);
    if (!text) throw new LlmError("llm_bad_output", "Respuesta sin texto.", usage);
    try {
      return { data: parseCleanJson(text), usage };
    } catch {
      throw new LlmError("llm_bad_output", "La respuesta no es JSON válido.", usage);
    }
  }

  /** Lee la respuesta por partes y la devuelve como una sola. Si ya llegó texto, un corte no se reintenta. */
  private async stream(params: Parameters<GenAiLike["models"]["generateContentStream"]>[0], req: JsonRequest, onText: (t: string) => void): Promise<ResponseLike> {
    let text = "";
    const all: ResponseLike = {};
    let finishReason: string | undefined;
    try {
      for await (const part of (await this.client.models.generateContentStream(params)) as AsyncIterable<ResponseLike>) {
        all.modelVersion = part.modelVersion ?? all.modelVersion;
        all.usageMetadata = part.usageMetadata ?? all.usageMetadata; // cada parte trae el total acumulado
        all.promptFeedback = part.promptFeedback ?? all.promptFeedback;
        finishReason = part.candidates?.[0]?.finishReason ?? finishReason;
        const more = textOf(part);
        if (!more) continue;
        text += more;
        onText(text);
      }
    } catch (e) {
      if (!text) throw e;
      throw new LlmError("llm_interrupted", "La respuesta del proveedor se cortó.", usageOf(all, req, params.model));
    }
    all.candidates = [{ finishReason, content: { parts: [{ text }] } }];
    return all;
  }
}

const textOf = (r: ResponseLike) =>
  (r.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");

/** Los tokens de razonamiento se facturan como salida: cuentan para el tope mensual. */
function usageOf(resp: ResponseLike, req: JsonRequest, model: string): LlmUsage {
  const u = resp.usageMetadata ?? {};
  return {
    purpose: req.purpose,
    model: resp.modelVersion || model,
    input_tokens: u.promptTokenCount ?? 0,
    output_tokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
  };
}

const quotaError = (retryAt: Date) => new LlmError("llm_quota_day", "Cuota diaria del proveedor agotada.", undefined, retryAt);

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
