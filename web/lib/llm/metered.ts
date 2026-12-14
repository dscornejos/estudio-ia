import { LlmError, type JsonRequest, type JsonResponse, type LlmClient, type LlmUsage } from "./types";

/** Dónde se registra el consumo (tabla llm_usage en producción, memoria en tests). */
export interface UsageSink {
  record(usage: LlmUsage): Promise<void>;
  /** Tokens (entrada + salida) gastados por la cuenta en el mes en curso. */
  tokensThisMonth(): Promise<number>;
}

/** Tope mensual de tokens por cuenta. Configurable con LLM_MONTHLY_TOKEN_CAP; 0 = sin tope. */
export const DEFAULT_MONTHLY_TOKEN_CAP = 2_000_000;

export function monthlyTokenCap(env: Record<string, string | undefined> = process.env): number {
  const raw = env.LLM_MONTHLY_TOKEN_CAP;
  if (!raw) return DEFAULT_MONTHLY_TOKEN_CAP;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_MONTHLY_TOKEN_CAP;
}

/**
 * Envuelve un LlmClient: antes de cada llamada aplica el tope de gasto (429) y después
 * registra los tokens, también los de llamadas fallidas que se facturan. Sin contenido.
 * El tope no es atómico: con llamadas en paralelo se puede pasar por unas pocas llamadas.
 */
export function metered(llm: LlmClient, sink: UsageSink, cap = monthlyTokenCap()): LlmClient {
  return {
    async completeJson(req: JsonRequest): Promise<JsonResponse> {
      if (cap > 0 && (await sink.tokensThisMonth()) >= cap) {
        throw new LlmError("llm_budget_exceeded", "Alcanzaste el tope mensual de generación con IA.");
      }
      let res: JsonResponse;
      try {
        res = await llm.completeJson(req);
      } catch (e) {
        if (e instanceof LlmError && e.usage) await sink.record(e.usage);
        throw e;
      }
      await sink.record(res.usage);
      return res;
    },
  };
}

/** Sink en memoria: tests y ejecuciones locales sin base de datos. */
export class MemoryUsageSink implements UsageSink {
  readonly entries: LlmUsage[] = [];
  constructor(private readonly startAt = 0) {}
  async record(usage: LlmUsage): Promise<void> {
    this.entries.push(usage);
  }
  async tokensThisMonth(): Promise<number> {
    return this.entries.reduce((n, u) => n + u.input_tokens + u.output_tokens, this.startAt);
  }
}
