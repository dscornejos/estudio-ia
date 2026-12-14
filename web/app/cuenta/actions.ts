"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { PRIVACY_VERSION } from "@/lib/legal";
import { log } from "@/lib/log";
import type { FormState } from "@/lib/auth/state";
import { fieldErrors, profileSchema } from "@/lib/auth/validation";
import { preferencesSchema } from "@/lib/study/preferences";
import { createClient, currentUser } from "@/lib/supabase/server";

async function sessionClient() {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/entrar");
  return { supabase, userId: user.id };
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

/** Preferencias de estudio: opciones cerradas que orientan lo que genera la IA. */
export async function updatePreferences(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = preferencesSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: "Revisa las opciones elegidas." };
  const { supabase, userId } = await sessionClient();
  const { error } = await supabase
    .from("study_preferences")
    .upsert({ owner_id: userId, ...parsed.data, updated_at: new Date().toISOString() }, { onConflict: "owner_id" });
  if (error) {
    log("error", { event: "preferences_update_failed", user_id: userId, error_code: error.code });
    return { message: "No pudimos guardar tus preferencias. Inténtalo de nuevo." };
  }
  revalidatePath("/cuenta");
  return { ok: true, message: "Preferencias guardadas." };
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
