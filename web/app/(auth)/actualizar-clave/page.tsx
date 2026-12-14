import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AuthShell } from "@/components/form";
import { currentUser } from "@/lib/supabase/server";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Cambiar contraseña · Estudio IA" };

async function Guarded() {
  await connection();
  if (!(await currentUser())) redirect("/entrar?error=enlace");
  return <PasswordForm />;
}

export default function Page() {
  return (
    <AuthShell title="Elige una contraseña nueva">
      <Suspense fallback={<p>Cargando…</p>}>
        <Guarded />
      </Suspense>
    </AuthShell>
  );
}
