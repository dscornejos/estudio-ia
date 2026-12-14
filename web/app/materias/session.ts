import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Redirige a /entrar si no hay sesión (mismo patrón que app/cuenta/page.tsx). */
export async function requireSession(): Promise<void> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect("/entrar");
}
