"use client";

import { useActionState } from "react";
import { Field, Notice, Submit } from "@/components/form";
import { initialState } from "@/lib/auth/state";
import { setProductEmails, updateProfile } from "./actions";

export function ProfileForm({ displayName }: { displayName: string }) {
  const [state, action, pending] = useActionState(updateProfile, initialState);
  return (
    <form action={action} className="flex flex-col gap-3">
      {state.message && <Notice ok={state.ok}>{state.message}</Notice>}
      <Field label="Nombre visible" name="display_name" defaultValue={displayName} autoComplete="nickname" error={state.errors?.display_name} />
      <div>
        <Submit pending={pending}>Guardar nombre</Submit>
      </div>
    </form>
  );
}

export function EmailsConsentForm({ granted }: { granted: boolean }) {
  const [state, action, pending] = useActionState(setProductEmails, initialState);
  return (
    <form action={action} className="flex flex-col gap-3">
      {state.message && <Notice ok={state.ok}>{state.message}</Notice>}
      <p>{granted ? "Recibes correos con novedades." : "No recibes correos con novedades."}</p>
      <input type="hidden" name="granted" value={granted ? "false" : "true"} />
      <div>
        <Submit pending={pending}>{granted ? "Dejar de recibirlos" : "Quiero recibirlos"}</Submit>
      </div>
    </form>
  );
}
