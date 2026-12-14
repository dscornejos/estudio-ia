import { z } from "zod";
import { llmProvider, PROVIDER_KEY } from "./llm/models";

/**
 * Configuración del servidor. Solo se informan nombres de variables ausentes,
 * nunca sus valores.
 */
/** Lo que necesitan las cuentas (registro, entrada, enlaces de correo). No incluye la IA. */
const authEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  /** URL pública de la app; base de los enlaces de correo (no se confía en la cabecera Host). */
  SITE_URL: z.url(),
  /** Secreto para resumir las claves del límite de intentos (REQ-005). */
  LOGIN_THROTTLE_SECRET: z.string().min(32),
});

/** Configuración completa del servidor: cuentas + IA + material. */
const serverEnvSchema = authEnvSchema.extend({
  /** anthropic (por defecto) o gemini; la clave exigida depende de él (ver checkServerEnv). */
  LLM_PROVIDER: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  /** Clave secreta de Supabase: solo servidor y worker (URL firmadas del almacenamiento privado, ingesta). */
  SUPABASE_SECRET_KEY: z.string().min(1),
});

export type AuthEnv = z.infer<typeof authEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export type EnvCheck<T> =
  | { ok: true; env: T }
  | { ok: false; missing: string[] };

function check<T>(schema: z.ZodType<T>, env: Record<string, string | undefined>): EnvCheck<T> {
  const parsed = schema.safeParse(env);
  if (parsed.success) return { ok: true, env: parsed.data };
  const missing = [...new Set(parsed.error.issues.map((i) => String(i.path[0])))].sort();
  return { ok: false, missing };
}

/** Configuración completa (salud del servicio, núcleo IA). */
export function checkServerEnv(env: Record<string, string | undefined> = process.env): EnvCheck<ServerEnv> {
  const base = check(serverEnvSchema, env);
  const key = PROVIDER_KEY[llmProvider(env)];
  if (env[key]) return base;
  const missing = [...new Set([...(base.ok ? [] : base.missing), key])].sort();
  return { ok: false, missing };
}

/** Solo lo que necesitan las cuentas: sin clave de IA siguen funcionando. */
export function checkAuthEnv(env: Record<string, string | undefined> = process.env): EnvCheck<AuthEnv> {
  return check(authEnvSchema, env);
}
