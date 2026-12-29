import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell, Notice } from "@/components/form";
import { SignedOut } from "@/components/offline/signed-out";
import { signupsClosed } from "@/lib/auth/signups";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar · Estudiora" };

const NOTICES: Record<string, string> = {
  enlace: "El enlace no es válido o ya caducó. Pide uno nuevo.",
};

// Aviso que llega por la URL. Va en su propio límite de Suspense para que el formulario
// no se vuelva a montar (y pierda su estado) cuando una acción actualiza la página.
async function LinkNotice({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  const text = typeof error === "string" ? NOTICES[error] : undefined;
  return text ? <Notice>{text}</Notice> : null;
}

export default function Page(props: PageProps<"/entrar">) {
  return (
    <AuthShell title="Entra a Estudiora">
      <Suspense fallback={null}>
        <LinkNotice searchParams={props.searchParams} />
      </Suspense>
      <SignedOut />
      <LoginForm signups={!signupsClosed()} />
    </AuthShell>
  );
}
