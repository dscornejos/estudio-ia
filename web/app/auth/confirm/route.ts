import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { log } from "@/lib/log";
import { redirectBase } from "@/lib/auth/redirect";
import { safeNext } from "@/lib/auth/validation";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES: EmailOtpType[] = ["signup", "recovery", "email_change", "email", "invite", "magiclink"];

/** Destino de los enlaces de correo: confirmar cuenta, recuperar contraseña, cambiar correo. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const base = redirectBase(request.url);
  const supabase = await createClient();

  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  // Con PKCE el enlace trae ?code y no ?type; el flujo lo marca la app al pedir el enlace.
  const flow = type ?? params.get("flow");

  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type && OTP_TYPES.includes(type)) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  }

  if (!ok) {
    log("warn", { event: "auth_link_invalid", route: "/auth/confirm" });
    return NextResponse.redirect(new URL("/entrar?error=enlace", base));
  }
  if (flow === "email_change") await supabase.rpc("audit", { p_action: "email_change" });
  if (flow === "recovery") await supabase.rpc("audit", { p_action: "password_reset_request" });
  return NextResponse.redirect(new URL(next, base));
}
