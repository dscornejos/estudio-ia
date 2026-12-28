import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * Cookies de sesión (REQ-004). @supabase/ssr las crea legibles desde JavaScript por defecto; aquí ningún
 * componente cliente usa Supabase, así que van HttpOnly: un script inyectado no puede robar la sesión.
 * Secure solo si la app se sirve por https (en local es http y el navegador las descartaría).
 */
export function sessionCookieOptions(siteUrl: string | undefined = process.env.SITE_URL): CookieOptionsWithName {
  return { path: "/", sameSite: "lax", httpOnly: true, secure: siteUrl?.startsWith("https://") ?? false };
}
