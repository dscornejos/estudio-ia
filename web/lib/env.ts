import { z } from "zod";

/**
 * Configuración del servidor. Solo se informan nombres de variables ausentes,
 * nunca sus valores.
 */
const serverEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  ANTHROPIC_API_KEY: z.string().min(1),
  /** URL pública de la app; base de los enlaces de correo (no se confía en la cabecera Host). */
  SITE_URL: z.url(),
  /** Secreto para resumir las claves del límite de intentos (REQ-005). */
  LOGIN_THROTTLE_SECRET: z.string().min(32),
  /** Clave secreta de Supabase: solo servidor y worker (URL firmadas del almacenamiento privado, ingesta). */
  SUPABASE_SECRET_KEY: z.string().min(1),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export type EnvCheck =
  | { ok: true; env: ServerEnv }
  | { ok: false; missing: string[] };

export function checkServerEnv(env: Record<string, string | undefined> = process.env): EnvCheck {
  const parsed = serverEnvSchema.safeParse(env);
  if (parsed.success) return { ok: true, env: parsed.data };
  const missing = [...new Set(parsed.error.issues.map((i) => String(i.path[0])))].sort();
  return { ok: false, missing };
}
