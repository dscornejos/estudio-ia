"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, Notice, Submit } from "@/components/form";
import { initialState } from "@/lib/auth/state";
import { signup } from "../actions";

export function SignupForm() {
  const [state, action, pending] = useActionState(signup, initialState);
  if (state.ok) return <Notice ok>{state.message}</Notice>;
  const e = state.errors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.message && <Notice>{state.message}</Notice>}
      <Field label="Correo" name="email" type="email" autoComplete="email" error={e.email} />
      <Field label="¿Cómo quieres que te llamemos?" name="display_name" autoComplete="nickname" error={e.display_name} />
      <Field
        label="Contraseña"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="Al menos 10 caracteres, con letras y números."
        error={e.password}
      />
      <fieldset className="flex flex-col gap-1" aria-describedby={e.age ? "age-error" : undefined}>
        <legend className="font-medium">¿Tienes 16 años o más?</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="age" value="16_o_mas" /> Sí
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="age" value="menor_16" /> No
        </label>
        {e.age && (
          <p id="age-error" className="text-sm text-red-700 dark:text-red-400">
            {e.age}
          </p>
        )}
      </fieldset>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="accept_terms" className="mt-1" aria-describedby={e.accept_terms ? "terms-error" : undefined} />
        <span>
          Acepto los <Link href="/legal/terminos" className="underline">términos</Link> y la{" "}
          <Link href="/legal/privacidad" className="underline">política de privacidad</Link>.
        </span>
      </label>
      {e.accept_terms && (
        <p id="terms-error" className="text-sm text-red-700 dark:text-red-400">
          {e.accept_terms}
        </p>
      )}
      <label className="flex items-start gap-2">
        <input type="checkbox" name="product_emails" className="mt-1" />
        <span>Quiero recibir correos con novedades de Estudio IA (opcional).</span>
      </label>
      <Submit pending={pending}>Crear cuenta</Submit>
      <p className="text-sm">
        ¿Ya tienes cuenta? <Link href="/entrar" className="underline">Entra</Link>
      </p>
    </form>
  );
}
