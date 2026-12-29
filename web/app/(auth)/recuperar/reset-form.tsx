"use client";

import { useActionState } from "react";
import { Field, Notice, Submit } from "@/components/form";
import { initialState } from "@/lib/auth/state";
import { requestPasswordReset } from "../actions";

export function ResetForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initialState);
  if (state.ok) return <Notice ok>{state.message}</Notice>;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.message && <Notice>{state.message}</Notice>}
      <Field label="Correo de tu cuenta" name="email" type="email" autoComplete="email" defaultValue={state.values?.email} error={state.errors?.email} />
      <Submit pending={pending}>Enviar enlace</Submit>
    </form>
  );
}
