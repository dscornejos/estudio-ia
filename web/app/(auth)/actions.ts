"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { checkAuthEnv } from "@/lib/env";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legal";
import { log } from "@/lib/log";
import type { FormState } from "@/lib/auth/state";
import { signupsClosed } from "@/lib/auth/signups";
import { clientIp, retryMessage, throttleKeys } from "@/lib/auth/throttle";
import {
  fieldErrors,
  loginSchema,
  newPasswordSchema,
  parseSignup,
  resetRequestSchema,
} from "@/lib/auth/validation";
import { createClient, currentUser } from "@/lib/supabase/server";

const UNAVAILABLE: FormState = { message: "El servicio no está disponible en este momento. Inténtalo más tarde." };
const CHECK_EMAIL =
  "Si el correo es válido, te enviamos un enlace para confirmar tu cuenta. Revisa tu bandeja de entrada y la de spam.";

function config() {
  const check = checkAuthEnv();
  return check.ok ? check.env : null;
}

/** Devuelve el estado con los campos escritos (sin contraseñas) para volver a pintarlos. */
function keep(state: FormState, form: FormData, names: string[]): FormState {
  const values = Object.fromEntries(names.flatMap((n) => { const v = form.get(n); return typeof v === "string" ? [[n, v.slice(0, 320)]] : []; }));
  return { ...state, values };
}

/** Registro (REQ-001, REQ-002, REQ-003). */
export async function signup(_prev: FormState, form: FormData): Promise<FormState> {
  const state = await trySignup(form);
  return state.ok ? state : keep(state, form, ["email", "display_name", "age", "accept_terms", "product_emails"]);
}

async function trySignup(form: FormData): Promise<FormState> {
  if (signupsClosed()) return { message: "El registro está cerrado: por ahora Estudiora es privada." };
  const parsed = parseSignup(form);
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const input = parsed.data;

  // Menor de 16: no se llama al proveedor de identidad ni se guarda nada (REQ-002).
  if (input.age === "menor_16") {
    return { message: "Por ahora Estudiora es solo para personas de 16 años o más." };
  }

  const env = config();
  if (!env) return UNAVAILABLE;
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo: `${env.SITE_URL}/auth/confirm?next=/cuenta`,
      data: {
        display_name: input.display_name,
        age_confirmed_16: true,
        terms_version: TERMS_VERSION,
        privacy_version: PRIVACY_VERSION,
        product_emails: input.product_emails,
      },
    },
  });

  if (error) {
    if (error.code === "weak_password") {
      return { errors: { password: "Esa contraseña es demasiado débil o aparece en filtraciones conocidas." } };
    }
    if (error.code === "over_email_send_rate_limit" || error.status === 429) {
      return { message: "Hiciste demasiados intentos. Espera unos minutos y vuelve a probar." };
    }
    // Correo ya registrado y otros casos: mismo mensaje para no revelar si la cuenta existe.
    if (error.code !== "user_already_exists") {
      log("warn", { event: "signup_failed", error_code: error.code ?? "unknown" });
    }
  }
  return { ok: true, message: CHECK_EMAIL };
}

/** Inicio de sesión con límite de intentos (REQ-005). */
export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  return keep(await tryLogin(form), form, ["email"]);
}

async function tryLogin(form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  const env = config();
  if (!env) return UNAVAILABLE;
  const h = await headers();
  const keys = throttleKeys(env.LOGIN_THROTTLE_SECRET, clientIp(h.get("x-forwarded-for"), h.get("x-real-ip")), parsed.data.email);

  const supabase = await createClient();
  const { data: wait, error: throttleError } = await supabase.rpc("login_retry_after", { p_pair: keys.pair, p_ip: keys.ip });
  if (throttleError) {
    log("error", { event: "login_throttle_unavailable", error_code: throttleError.code });
    return UNAVAILABLE;
  }
  if (typeof wait === "number" && wait > 0) return { message: retryMessage(wait) };

  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    await supabase.rpc("login_failed", { p_pair: keys.pair, p_ip: keys.ip });
    if (error.code === "email_not_confirmed") {
      return { message: "Confirma tu correo con el enlace que te enviamos antes de entrar." };
    }
    return { message: "Correo o contraseña incorrectos." };
  }
  await supabase.rpc("audit", { p_action: "login" });
  redirect("/estudio");
}

/** Pide el enlace para restablecer la contraseña; siempre responde lo mismo (REQ-008). */
export async function requestPasswordReset(_prev: FormState, form: FormData): Promise<FormState> {
  const state = await tryReset(form);
  return state.ok ? state : keep(state, form, ["email"]);
}

async function tryReset(form: FormData): Promise<FormState> {
  const parsed = resetRequestSchema.safeParse({ email: form.get("email") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const env = config();
  if (!env) return UNAVAILABLE;
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${env.SITE_URL}/auth/confirm?next=/actualizar-clave&flow=recovery`,
  });
  if (error && error.status !== 429) log("warn", { event: "password_reset_failed", error_code: error.code ?? "unknown" });
  return {
    ok: true,
    message: "Si hay una cuenta con ese correo, te enviamos un enlace para cambiar la contraseña. Caduca en 30 minutos.",
  };
}

/** Cambia la contraseña y cierra las demás sesiones (REQ-008). */
export async function updatePassword(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({ password: form.get("password"), confirm: form.get("confirm") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const supabase = await createClient();
  if (!(await currentUser(supabase))) redirect("/entrar");

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "weak_password") return { errors: { password: "Esa contraseña es demasiado débil." } };
    if (error.code === "same_password") return { errors: { password: "Usa una contraseña distinta de la anterior." } };
    if (error.code === "reauthentication_needed") {
      return { message: "Por seguridad, vuelve a entrar o pide un enlace nuevo antes de cambiar la contraseña." };
    }
    log("warn", { event: "password_update_failed", error_code: error.code ?? "unknown" });
    return { message: "No pudimos cambiar la contraseña. Inténtalo de nuevo." };
  }
  await supabase.auth.signOut({ scope: "others" });
  await supabase.rpc("audit", { p_action: "password_change" });
  return { ok: true, message: "Listo. Cambiamos tu contraseña y cerramos tus otras sesiones." };
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("audit", { p_action: "logout" });
  await supabase.auth.signOut({ scope: "local" });
  redirect("/entrar");
}
