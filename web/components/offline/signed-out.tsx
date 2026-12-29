"use client";

import { useEffect } from "react";
import { forgetAttempts } from "@/components/offline/agent";
import { wipeDecks } from "@/lib/offline/decks";

/** En la pantalla de entrar ya no hay sesión (se cerró o caducó): no debe quedar material en el dispositivo. */
export function SignedOut() {
  useEffect(() => {
    forgetAttempts();
    void wipeDecks().catch(() => {});
  }, []);
  return null;
}
