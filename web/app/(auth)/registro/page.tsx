import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell, Notice } from "@/components/form";
import { linkBtn } from "@/components/styles";
import { signupsClosed } from "@/lib/auth/signups";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Crear cuenta · Estudiora" };

export default function Page() {
  return (
    <AuthShell title="Crea tu cuenta">
      {signupsClosed() ? (
        <Notice>
          El registro está cerrado: por ahora Estudiora es privada. Si ya tienes cuenta,{" "}
          <Link href="/entrar" className={linkBtn}>entra aquí</Link>.
        </Notice>
      ) : (
        <SignupForm />
      )}
    </AuthShell>
  );
}
