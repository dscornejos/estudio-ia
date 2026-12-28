/**
 * Política de contenido: aunque se colara un script en una página, no podría cargar código de otro dominio
 * ni enviar datos fuera del propio servidor y de Supabase (subida directa de archivos). 'unsafe-inline' en
 * scripts es necesario mientras las páginas se prerendericen: Next incrusta ahí sus datos y no hay petición
 * a la que asociar un nonce.
 */
export function contentSecurityPolicy(supabaseUrl: string | undefined, dev: boolean): string {
  let storage = "";
  try {
    if (supabaseUrl) storage = ` ${new URL(supabaseUrl).origin}`;
  } catch {
    // URL mal configurada: la app ya lo informa en /api/health.
  }
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${storage}${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
