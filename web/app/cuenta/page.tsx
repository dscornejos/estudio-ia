import type { Metadata } from "next";
import { ListSkeleton, PageShell } from "@/components/study-ui";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { logout } from "../(auth)/actions";
import { createClient, currentUser } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { studyPreferences } from "@/lib/study/queries";
import { EmailsConsentForm, ProfileForm } from "./account-forms";
import { PreferencesForm } from "./preferences-form";
import { ThemeChoice } from "./theme-choice";

export const metadata: Metadata = { title: "Mi cuenta · Estudiora" };

async function Account() {
  await connection();
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/entrar");
  const userId = user.id;

  const [{ data: profile }, { data: consent }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    supabase.from("current_consents").select("granted").eq("owner_id", userId).eq("purpose", "product_emails").maybeSingle(),
  ]);
  if (!profile) redirect("/entrar");
  const prefs = await studyPreferences(supabase as unknown as SupabaseClient);
  const email = user.email ?? "";

  return (
    <>
      <p className="text-zinc-700 dark:text-zinc-300">
        Hola, {profile.display_name}. Entraste como <span className="font-medium">{email}</span>.
      </p>
      <section aria-labelledby="perfil" className="flex flex-col gap-3">
        <h2 id="perfil" className="text-lg font-medium">Perfil</h2>
        <ProfileForm displayName={profile.display_name} />
      </section>
      <section aria-labelledby="preferencias" className="flex flex-col gap-3">
        <h2 id="preferencias" className="scroll-mt-6 text-lg font-medium">Cómo prefieres estudiar</h2>
        <p className="text-zinc-700 dark:text-zinc-300">La IA las tiene en cuenta en lo que generes desde ahora. Lo que ya tienes no cambia.</p>
        <PreferencesForm prefs={prefs} />
      </section>
      <section aria-labelledby="apariencia" className="flex flex-col gap-3">
        <h2 id="apariencia" className="text-lg font-medium">Apariencia</h2>
        <ThemeChoice />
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
    <PageShell>
      <h1 className="text-2xl font-semibold tracking-tight">Mi cuenta</h1>
      <Suspense fallback={<ListSkeleton label="Cargando tu cuenta…" />}>
        <Account />
      </Suspense>
    </PageShell>
  );
}
