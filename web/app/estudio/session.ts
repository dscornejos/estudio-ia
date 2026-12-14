import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient, currentUser } from "@/lib/supabase/server";

/** Cliente de Supabase con la sesión validada, o redirige a /entrar. connection() evita prerenderizar. */
export async function sessionOrRedirect(): Promise<SupabaseClient> {
  await connection();
  const supabase = await createClient();
  if (!(await currentUser(supabase))) redirect("/entrar");
  return supabase as unknown as SupabaseClient;
}
