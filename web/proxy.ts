import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/lib/http/csp";
import { sessionCookieOptions } from "@/lib/supabase/cookies";

/**
 * Refresca la sesión de Supabase una vez por navegación y la reescribe en cookies. Añade la política de
 * contenido (aquí y no en next.config: necesita la URL de Supabase del entorno en ejecución).
 * No decide permisos: cada página y acción comprueba la sesión por su cuenta.
 */
export async function proxy(request: NextRequest) {
  // /sin-conexion es igual para todos y no usa la sesión.
  const response = request.nextUrl.pathname === "/sin-conexion" ? NextResponse.next() : await refreshSession(request);
  response.headers.set(
    "content-security-policy",
    contentSecurityPolicy(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NODE_ENV === "development"),
  );
  return response;
}

async function refreshSession(request: NextRequest): Promise<NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [h, v] of Object.entries(headers ?? {})) response.headers.set(h, v);
      },
    },
  });
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/health|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
