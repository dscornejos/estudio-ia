"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { device, download, verify, wipeDecks } from "@/lib/offline/decks";
import { pending } from "@/lib/offline/outbox";
import { sync } from "@/lib/offline/sync";
import { canStudyOffline, installWorker } from "@/lib/offline/worker";

const FRESH_MS = 10 * 60_000;
const RETRY_MS = 30_000;
/** Cuentas cuyas respuestas no se pueden enviar con la sesión actual: se vuelve a probar cada tanto. */
const blocked = new Map<string, number>();
let triedAt = 0;
let verified = false;
let working = false;

/** Al salir de una cuenta: con la siguiente se prueba todo de nuevo. */
export function forgetAttempts() {
  blocked.clear();
  triedAt = 0;
  verified = false;
}

/** Envía lo pendiente y renueva las tarjetas guardadas. Devuelve cuántas respuestas entraron. */
async function work(): Promise<number> {
  let saved = 0;
  const owner = await device();
  // Una vez por carga: si se entró con otra cuenta o la sesión terminó, las tarjetas guardadas se borran ya.
  if (owner?.on && !verified && navigator.onLine) verified = await verify(owner.userId);
  for (const userId of new Set((await pending()).map((a) => a.userId))) {
    if ((blocked.get(userId) ?? 0) > Date.now()) continue;
    const r = await sync(userId);
    saved += r.saved.length;
    if ((r.stop === "sesion" || r.stop === "otra-cuenta") && owner?.userId === userId) await wipeDecks();
    if (r.stop === "otra-cuenta") blocked.set(userId, Date.now() + FRESH_MS);
    else blocked.delete(userId);
  }
  const d = await device();
  if (d?.on && canStudyOffline() && (saved > 0 || (Date.now() - (d.savedAt ?? 0) > FRESH_MS && Date.now() - triedAt > FRESH_MS))) {
    triedAt = Date.now();
    void installWorker().catch(() => {});
    const r = await download(d.userId);
    if (r === "sin-red" || r === "sesion" || r === "cambio") triedAt = 0;
  }
  return saved;
}

/**
 * Trabajo de fondo en las pantallas con sesión: al abrir, al volver la conexión y al volver a la pestaña.
 * No pinta nada. En el repaso no recarga la página: cambiaría las tarjetas a mitad de la sesión.
 */
export function OfflineAgent() {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (working || document.hidden) return;
      working = true;
      try {
        const saved = await work();
        if (alive && saved > 0 && !/\/flashcards$|^\/sin-conexion$/.test(pathname)) router.refresh();
      } catch {
        // Sin almacén o sin espacio: la app sigue funcionando con conexión.
      } finally {
        working = false;
      }
    };
    void run();
    const again = () => void run();
    const id = setInterval(() => void pending().then((p) => (p.length > 0 ? run() : undefined), () => {}), RETRY_MS);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      alive = false;
      clearInterval(id);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [router, pathname]);
  return null;
}
