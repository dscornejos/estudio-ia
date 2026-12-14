import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentUser } from "@/lib/supabase/server";

/**
 * Redirige a /entrar si no hay sesión válida (getUser contra Auth, no solo la firma del token).
 * connection() primero: la página es dinámica y no se prerenderiza con Cache Components.
 */
export async function requireSession(): Promise<void> {
  await connection();
  if (!(await currentUser())) redirect("/entrar");
}
