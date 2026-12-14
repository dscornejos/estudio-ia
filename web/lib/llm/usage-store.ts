import type { SupabaseClient } from "@supabase/supabase-js";
import type { UsageSink } from "./metered";
import { LlmError, type LlmUsage } from "./types";

/**
 * Sink sobre la tabla llm_usage. Usa el cliente de Supabase de la sesión: owner_id lo pone
 * la base (default auth.uid()) y RLS limita la lectura a la propia cuenta.
 */
export class SupabaseUsageSink implements UsageSink {
  constructor(private readonly db: SupabaseClient) {}

  async record(u: LlmUsage): Promise<void> {
    const { error } = await this.db.from("llm_usage").insert({
      purpose: u.purpose,
      model: u.model,
      input_tokens: u.input_tokens,
      output_tokens: u.output_tokens,
    });
    if (error) throw new LlmError("llm_unavailable", "No se pudo registrar el consumo de tokens.");
  }

  async tokensThisMonth(): Promise<number> {
    const { data, error } = await this.db.rpc("llm_tokens_this_month");
    if (error) throw new LlmError("llm_unavailable", "No se pudo leer el consumo de tokens.");
    return Number(data ?? 0);
  }
}
