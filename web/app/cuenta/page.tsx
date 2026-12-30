import type { Metadata } from "next";
import { linkBtn, ListSkeleton, muted, PageShell } from "@/components/study-ui";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { logout } from "../(auth)/actions";
import { createClient, currentUser } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { studyPreferences } from "@/lib/study/queries";
import { EmailsConsentForm, ProfileForm } from "./account-forms";
import { PreferencesForm } from "./preferences-form";
import { LogoutButton } from "@/components/offline/logout-button";
import { OfflineToggle } from "@/components/offline/toggle";
import { ThemeChoice } from "./theme-choice";
import { Reminders } from "@/components/reminders/reminders";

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
      <p className={muted}>
        Hola, {profile.display_name}. Entraste como <span className="font-medium">{email}</span>.
      </p>
      <section aria-labelledby="perfil" className="flex flex-col gap-4 border-t border-zinc-300 pt-7 dark:border-zinc-700">
        <h2 id="perfil" className="text-xl font-bold">Perfil</h2>
        <ProfileForm displayName={profile.display_name} />
      </section>
      <section aria-labelledby="preferencias" className="flex flex-col gap-4 border-t border-zinc-300 pt-7 dark:border-zinc-700">
        <h2 id="preferencias" className="scroll-mt-6 text-xl font-bold">Cómo prefieres estudiar</h2>
        <p className={muted}>La IA las tiene en cuenta en lo que generes desde ahora. Lo que ya tienes no cambia.</p>
        <PreferencesForm prefs={prefs} />
      </section>
      <section aria-labelledby="recordatorios" className="flex flex-col gap-4 border-t border-zinc-300 pt-7 dark:border-zinc-700">
        <h2 id="recordatorios" className="scroll-mt-6 text-xl font-bold">Recordatorios de repaso</h2>
        <Reminders />
      </section>
      <section aria-labelledby="apariencia" className="flex flex-col gap-4 border-t border-zinc-300 pt-7 dark:border-zinc-700">
        <h2 id="apariencia" className="text-xl font-bold">Este dispositivo</h2>
        <ThemeChoice />
        <OfflineToggle userId={userId} />
      </section>
      <section aria-labelledby="correos" className="flex flex-col gap-4 border-t border-zinc-300 pt-7 dark:border-zinc-700">
        <h2 id="correos" className="text-xl font-bold">Correos opcionales</h2>
        <EmailsConsentForm granted={consent?.granted ?? false} />
      </section>
      <section aria-labelledby="seguridad" className="flex flex-col gap-4 border-t border-zinc-300 pt-7 dark:border-zinc-700">
        <h2 id="seguridad" className="text-xl font-bold">Seguridad</h2>
        <a href="/actualizar-clave" className={`${linkBtn} w-fit`}>Cambiar contraseña</a>
        <LogoutButton userId={userId} logout={logout} />
      </section>
    </>
  );
}

export default function Page() {
  return (
    <PageShell narrow>
      <h1 className="text-3xl font-extrabold">Mi cuenta</h1>
      <Suspense fallback={<ListSkeleton label="Cargando tu cuenta…" />}>
        <Account />
      </Suspense>
    </PageShell>
  );
}
