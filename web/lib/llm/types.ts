/**
 * Contrato de la pasarela LLM (FU-04). El resto de la app solo conoce esta interfaz:
 * cambiar de proveedor = escribir otra implementación de LlmClient.
 */
import type { ModelRoles } from "./models";

export type Effort = "low" | "medium" | "high";

/** Para qué se usó el modelo; se guarda en llm_usage.purpose (sin contenido). */
export type LlmPurpose = "classify" | "generate" | "mock" | "tutor" | "ocr";

export type JsonRequest = {
  purpose: LlmPurpose;
  /** Rol de modelo (ver modelRoles): planning para clasificar, generation para generar. */
  role: keyof ModelRoles;
  system: string;
  user: string;
  /** Imágenes que acompañan al texto, en orden. */
  images?: { mime: "image/jpeg"; base64: string }[];
  /** JSON Schema de la salida (structured outputs). La salida se vuelve a validar con zod. */
  schema: Record<string, unknown>;
  effort: Effort;
  maxTokens?: number;
  /**
   * Si se pasa y el proveedor lo permite, la respuesta llega por partes: recibe el texto acumulado.
   * Es opcional para el proveedor; el resultado final es siempre el que devuelve completeJson.
   */
  onText?: (accumulated: string) => void;
};

export type LlmUsage = {
  purpose: LlmPurpose;
  model: string;
  input_tokens: number;
  output_tokens: number;
};

export type JsonResponse = { data: unknown; usage: LlmUsage };

export interface LlmClient {
  completeJson(req: JsonRequest): Promise<JsonResponse>;
}

/** Códigos estables: se pueden guardar en jobs.last_error_code y mapear a HTTP sin contenido. */
export type LlmErrorCode =
  | "llm_auth"
  | "llm_rate_limited"
  | "llm_quota_day"
  | "llm_refusal"
  | "llm_truncated"
  | "llm_bad_output"
  | "llm_bad_request"
  | "llm_unavailable"
  /** La respuesta empezó a llegar y se cortó: lo recibido por onText es aprovechable. */
  | "llm_interrupted"
  | "llm_budget_exceeded";

export class LlmError extends Error {
  constructor(
    readonly code: LlmErrorCode,
    message: string,
    /** Tokens consumidos aunque la llamada no sirva (refusal, max_tokens...): cuentan para el tope. */
    readonly usage?: LlmUsage,
    /** Cuándo tiene sentido volver a intentarlo (p. ej. al renovarse la cuota diaria). */
    readonly retryAt?: Date,
  ) {
    super(message);
    this.name = "LlmError";
  }

  /** Estado HTTP sugerido para problem(). */
  get httpStatus(): number {
    switch (this.code) {
      case "llm_rate_limited":
      case "llm_budget_exceeded":
        return 429;
      case "llm_refusal":
      case "llm_bad_output":
      case "llm_bad_request":
        return 422;
      default:
        return 503;
    }
  }
}
