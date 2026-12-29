"use client";

import { useEffect, useState } from "react";
import { muted } from "@/components/styles";
import { device, deckSummary, turnOff, turnOn } from "@/lib/offline/decks";
import { canStudyOffline, installWorker, removeWorker } from "@/lib/offline/worker";

type State = { on: boolean; cards: number; savedAt: number | null };

const when = (ms: number) => new Date(ms).toLocaleString("es-PE", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

/** Activa o apaga guardar tarjetas en este dispositivo. No aparece donde el navegador no puede. */
export function OfflineToggle({ userId }: { userId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!canStudyOffline()) return;
    let alive = true;
    void (async () => {
      const d = await device();
      const on = !!d?.on && d.userId === userId;
      const cards = on ? (await deckSummary()).cards : 0;
      if (alive) setState({ on, cards, savedAt: on ? d.savedAt : null });
    })()
      .catch(() => {})
      .finally(() => alive && setBusy(false));
    return () => {
      alive = false;
    };
  }, [userId, version]);

  async function change(on: boolean) {
    setBusy(true);
    setError("");
    try {
      if (on) {
        await installWorker();
        const r = await turnOn(userId);
        if (r !== "ok" && r !== "pendientes" && r !== "cambio") {
          await turnOff();
          setError("No pudimos guardar tus tarjetas. Revisa tu conexión e inténtalo de nuevo.");
        }
      } else {
        await turnOff();
        await removeWorker();
      }
    } catch {
      await turnOff().catch(() => {});
      setError("No pudimos preparar el estudio sin conexión. Revisa tu conexión y el espacio libre, e inténtalo de nuevo.");
    }
    setVersion((v) => v + 1);
  }

  if (!state) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 font-semibold">
        <input type="checkbox" role="switch" className="size-5 accent-blue-700 dark:accent-blue-400" checked={state.on} disabled={busy} onChange={(e) => void change(e.target.checked)} />
        Estudiar sin conexión en este dispositivo
      </label>
      <p role="status" className={`max-w-prose text-sm ${muted}`}>
        {busy
          ? "Preparando…"
          : state.on
            ? `${state.savedAt ? `${state.cards} ${state.cards === 1 ? "tarjeta guardada" : "tarjetas guardadas"} (${when(state.savedAt)}).` : "Guardaremos tus tarjetas la próxima vez que abras la app con conexión."} Sin internet, abre Estudiora como siempre. Al cerrar sesión se borran de aquí.`
            : "Guarda aquí las tarjetas de los próximos 7 días. Quien use este dispositivo podrá verlas sin tu contraseña: no lo actives en uno compartido."}
      </p>
      {error && <p role="alert" className="text-sm text-red-800 dark:text-red-300">{error}</p>}
    </div>
  );
}
