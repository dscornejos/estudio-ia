import { redirect } from "next/navigation";
import { currentUser } from "@/lib/supabase/server";

/** Redirige a /entrar si no hay sesión válida (getUser contra Auth, no solo la firma del token). */
export async function requireSession(): Promise<void> {
  if (!(await currentUser())) redirect("/entrar");
}
