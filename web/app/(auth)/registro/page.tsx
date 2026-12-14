import type { Metadata } from "next";
import { AuthShell } from "@/components/form";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Crear cuenta · Estudiora" };

export default function Page() {
  return (
    <AuthShell title="Crea tu cuenta">
      <SignupForm />
    </AuthShell>
  );
}
