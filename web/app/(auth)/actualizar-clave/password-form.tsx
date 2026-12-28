"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, Notice, Submit } from "@/components/form";
import { linkBtn } from "@/components/styles";
import { initialState } from "@/lib/auth/state";
import { updatePassword } from "../actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, initialState);
  if (state.ok)
    return (
      <Notice ok>
        {state.message} <Link href="/cuenta" className={linkBtn}>Ir a mi cuenta</Link>
      </Notice>
    );
  const e = state.errors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.message && <Notice>{state.message}</Notice>}
      <Field label="Contraseña nueva" name="password" type="password" autoComplete="new-password" hint="Al menos 10 caracteres, con letras y números." error={e.password} />
      <Field label="Repite la contraseña" name="confirm" type="password" autoComplete="new-password" error={e.confirm} />
      <Submit pending={pending}>Cambiar contraseña</Submit>
    </form>
  );
}
