import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { sessionCookieOptions } from "./cookies";

/**
 * Cliente de Supabase para Server Components, Server Actions y Route Handlers.
 * La sesión vive en cookies HttpOnly que gestiona @supabase/ssr (REQ-004). Al pintar una página, el
 * marco y el contenido comparten cliente (cache dura solo esa petición).
 */
export const createClient = cache(async () => {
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
});

export type SessionUser = { id: string; email: string | null };

/**
 * Usuario de la sesión actual, validado contra el servidor de Auth, o null.
 * getUser() (no getClaims()) porque una sesión cerrada desde otro dispositivo
 * o tras cambiar la contraseña conserva un token con firma válida hasta que
 * caduca; solo el servidor de Auth sabe que ya no existe (REQ-008).
 */
export async function currentUser(supabase?: Awaited<ReturnType<typeof createClient>>): Promise<SessionUser | null> {
  return userOf(supabase ?? (await createClient()));
}

/** Auth no contestó bien (caída, límite de peticiones): no se sabe si hay sesión. */
export async function authUnavailable(): Promise<boolean> {
  const { error } = await authOf(await createClient());
  return !!error && (error.name === "AuthRetryableFetchError" || (error.status ?? 0) >= 500 || error.status === 429);
}

const authOf = cache((client: Awaited<ReturnType<typeof createClient>>) => client.auth.getUser());

const userOf = cache(async (client: Awaited<ReturnType<typeof createClient>>): Promise<SessionUser | null> => {
  const { data, error } = await authOf(client);
  if (error || !data?.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
});
