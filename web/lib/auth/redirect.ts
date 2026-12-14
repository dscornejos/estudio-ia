import { checkAuthEnv } from "@/lib/env";

/**
 * Base de las redirecciones tras un enlace de correo: SITE_URL, la misma que va
 * en los enlaces. request.url puede traer otro host (localhost frente a
 * 127.0.0.1, o el host interno de un proxy) y la cookie de sesión quedaría
 * guardada para el host equivocado.
 */
export function redirectBase(requestUrl: string, env: Record<string, string | undefined> = process.env): string {
  const check = checkAuthEnv(env);
  return check.ok ? check.env.SITE_URL : requestUrl;
}
