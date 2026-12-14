"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { PRIVACY_VERSION } from "@/lib/legal";
import { log } from "@/lib/log";
import type { FormState } from "@/lib/auth/state";
import { fieldErrors, profileSchema } from "@/lib/auth/validation";
import { createClient } from "@/lib/supabase/server";

async function sessionClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/entrar");
  return { supabase, userId };
}

/** Corregir el nombre visible (REQ-043). */
export async function updateProfile(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = profileSchema.safeParse({ display_name: form.get("display_name") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const { supabase, userId } = await sessionClient();
  const { error } = await supabase.from("profiles").update({ display_name: parsed.data.display_name }).eq("id", userId);
  if (error) {
    log("error", { event: "profile_update_failed", user_id: userId, error_code: error.code });
    return { message: "No pudimos guardar el cambio. Inténtalo de nuevo." };
  }
  await supabase.rpc("audit", { p_action: "profile_update" });
  revalidatePath("/cuenta");
  return { ok: true, message: "Guardado." };
}

/** Dar o retirar el consentimiento opcional de correos (REQ-003, REQ-043). */
export async function setProductEmails(_prev: FormState, form: FormData): Promise<FormState> {
  const granted = form.get("granted") === "true";
  const { supabase, userId } = await sessionClient();
  const { error } = await supabase
    .from("consents")
    .insert({ owner_id: userId, purpose: "product_emails", doc_version: PRIVACY_VERSION, granted });
  if (error) {
    log("error", { event: "consent_update_failed", user_id: userId, error_code: error.code });
    return { message: "No pudimos guardar tu preferencia. Inténtalo de nuevo." };
  }
  await supabase.rpc("audit", { p_action: "consent_change" });
  revalidatePath("/cuenta");
  return { ok: true, message: granted ? "Te enviaremos novedades." : "Ya no te enviaremos novedades." };
}
