"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, Notice, Submit } from "@/components/form";
import { initialState } from "@/lib/auth/state";
import { login } from "../actions";

export function LoginForm({ signups = true }: { signups?: boolean }) {
  const [state, action, pending] = useActionState(login, initialState);
  const e = state.errors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.message && <Notice>{state.message}</Notice>}
      <Field label="Correo" name="email" type="email" autoComplete="email" error={e.email} />
      <Field label="Contraseña" name="password" type="password" autoComplete="current-password" error={e.password} />
      <Submit pending={pending}>Entrar</Submit>
      <p className="flex flex-wrap justify-between gap-2 text-sm">
        <Link href="/recuperar" className="underline">Olvidé mi contraseña</Link>
        {signups && <Link href="/registro" className="underline">Crear una cuenta</Link>}
      </p>
    </form>
  );
}
