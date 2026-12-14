import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { logout } from "../(auth)/actions";
import { createClient } from "@/lib/supabase/server";
import { EmailsConsentForm, ProfileForm } from "./account-forms";

export const metadata: Metadata = { title: "Mi cuenta · Estudio IA" };

async function Account() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/entrar");

  const [{ data: profile }, { data: consent }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    supabase.from("current_consents").select("granted").eq("owner_id", userId).eq("purpose", "product_emails").maybeSingle(),
  ]);
  if (!profile) redirect("/entrar");
  const email = typeof claims.claims.email === "string" ? claims.claims.email : "";

  return (
    <>
      <p className="text-zinc-700 dark:text-zinc-300">
        Hola, {profile.display_name}. Entraste como <span className="font-medium">{email}</span>.
      </p>
      <section aria-labelledby="perfil" className="flex flex-col gap-3">
        <h2 id="perfil" className="text-lg font-medium">Perfil</h2>
        <ProfileForm displayName={profile.display_name} />
      </section>
      <section aria-labelledby="correos" className="flex flex-col gap-3">
        <h2 id="correos" className="text-lg font-medium">Correos opcionales</h2>
        <EmailsConsentForm granted={consent?.granted ?? false} />
      </section>
      <section aria-labelledby="seguridad" className="flex flex-col gap-3">
        <h2 id="seguridad" className="text-lg font-medium">Seguridad</h2>
        <a href="/actualizar-clave" className="underline">Cambiar contraseña</a>
        <form action={logout}>
          <button type="submit" className="underline">Cerrar sesión</button>
        </form>
      </section>
    </>
  );
}

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Mi cuenta</h1>
      <Suspense fallback={<p>Cargando tu cuenta…</p>}>
        <Account />
      </Suspense>
    </main>
  );
}
