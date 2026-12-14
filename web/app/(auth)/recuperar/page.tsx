import type { Metadata } from "next";
import { AuthShell } from "@/components/form";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Recuperar contraseña · Estudio IA" };

export default function Page() {
  return (
    <AuthShell title="Recupera tu contraseña">
      <ResetForm />
    </AuthShell>
  );
}
