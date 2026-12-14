import "server-only";
import { AnthropicLlm } from "./anthropic";
import { GeminiLlm } from "./gemini";
import { llmProvider, PROVIDER_KEY } from "./models";
import type { LlmClient } from "./types";

/**
 * Cliente LLM según LLM_PROVIDER (anthropic por defecto, o gemini). null si falta la credencial
 * del proveedor elegido: el worker marca entonces la generación como llm_not_configured.
 */
export function createLlm(env: Record<string, string | undefined> = process.env): LlmClient | null {
  const provider = llmProvider(env);
  const key = env[PROVIDER_KEY[provider]];
  if (!key) return null;
  return provider === "gemini" ? new GeminiLlm({ apiKey: key }) : new AnthropicLlm();
}
