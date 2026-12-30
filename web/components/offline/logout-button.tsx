"use client";

import { useState, useTransition } from "react";
import { btnSecondary } from "@/components/styles";
import { disablePush } from "@/components/reminders/device";
import { wipeDecks } from "@/lib/offline/decks";
import { pending } from "@/lib/offline/outbox";
import { sync } from "@/lib/offline/sync";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Antes de cerrar sesión envía lo pendiente (hasta 5 s) y borra las tarjetas guardadas en el dispositivo. */
export function LogoutButton({ userId, logout }: { userId: string; logout: () => Promise<void> }) {
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <form
      action={() =>
        start(async () => {
          setFailed(false);
          try {
            if ((await pending(userId)).length > 0) await Promise.race([sync(userId), wait(5000)]);
          } catch {}
          // Los avisos son de la cuenta: al salir se apagan en este dispositivo.
          await Promise.race([disablePush().catch(() => {}), wait(5000)]);
          await wipeDecks().catch(() => {});
          await logout().catch((e: unknown) => {
            // redirect() llega como excepción de Next y debe seguir su curso.
            if (typeof e === "object" && e && "digest" in e) throw e;
            setFailed(true);
          });
        })
      }
    >
      <button type="submit" disabled={busy} className={btnSecondary}>{busy ? "Cerrando sesión…" : "Cerrar sesión"}</button>
      {failed && <p role="alert" className="mt-2 text-sm text-red-800 dark:text-red-300">No pudimos cerrar tu sesión. Revisa tu conexión e inténtalo de nuevo.</p>}
    </form>
  );
}
