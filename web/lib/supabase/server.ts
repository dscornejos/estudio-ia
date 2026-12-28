import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { sessionCookieOptions } from "./cookies";

/**
 * Cliente de Supabase para Server Components, Server Actions y Route Handlers.
 * La sesión vive en cookies HttpOnly que gestiona @supabase/ssr (REQ-004).
 */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: sessionCookieOptions(),
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
          } catch {
            // En un Server Component no se pueden escribir cookies; el proxy ya refresca la sesión.
          }
        },
      },
    },
  );
}

export type SessionUser = { id: string; email: string | null };

/**
 * Usuario de la sesión actual, validado contra el servidor de Auth, o null.
 * getUser() (no getClaims()) porque una sesión cerrada desde otro dispositivo
 * o tras cambiar la contraseña conserva un token con firma válida hasta que
 * caduca; solo el servidor de Auth sabe que ya no existe (REQ-008).
 */
export async function currentUser(supabase?: Awaited<ReturnType<typeof createClient>>): Promise<SessionUser | null> {
  const client = supabase ?? (await createClient());
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
}
