"use client";

import { useEffect, useState } from "react";
import { btnPrimary, btnSecondary, field, muted, warning } from "@/components/styles";
import { isIos } from "@/lib/platform";
import { DEFAULT_HOUR, hourLabel, HOURS } from "@/lib/reminders/rules";
import { canPush, changeHour, currentSubscription, disablePush, enablePush, testPush } from "./device";

type State =
  | { kind: "cargando" | "instalar" | "sin-soporte" | "error" }
  | { kind: "listo"; publicKey: string; hour: number; endpoint: string | null; denied: boolean };

async function read(): Promise<State> {
  if (!canPush()) {
    const tab = !window.matchMedia("(display-mode: standalone)").matches;
    return { kind: tab && isIos(navigator.userAgent, navigator.maxTouchPoints) ? "instalar" : "sin-soporte" };
  }
  const sub = await currentSubscription();
  const res = await fetch(`/api/reminders${sub ? `?endpoint=${encodeURIComponent(sub.endpoint)}` : ""}`);
  if (!res.ok) return { kind: "error" };
  const { publicKey, hour, active } = (await res.json()) as { publicKey: string; hour: number; active: boolean };
  return { kind: "listo", publicKey, hour, endpoint: active && sub ? sub.endpoint : null, denied: Notification.permission === "denied" };
}

/** Activar o apagar el aviso diario en este dispositivo y elegir la hora. */
export function Reminders() {
  const [state, setState] = useState<State>({ kind: "cargando" });
  const [hour, setHour] = useState(DEFAULT_HOUR);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    void read()
      .catch((): State => ({ kind: "error" }))
      .then((s) => {
        if (!alive) return;
        setState(s);
        if (s.kind === "listo") setHour(s.hour);
        setBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [version]);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ text: await action(), error: false });
    } catch (e) {
      setMessage({ text: e instanceof Error && e.name === "Error" ? `${e.message}. Inténtalo de nuevo.` : "No pudimos completar la acción. Revisa tu conexión e inténtalo de nuevo.", error: true });
    }
    setVersion((v) => v + 1);
  }

  if (state.kind !== "listo") {
    if (state.kind === "cargando") return <p className={muted}>Comprobando este dispositivo…</p>;
    if (state.kind === "instalar") {
      return (
        <p className="max-w-prose">
          En iPhone o iPad, primero instala Estudiora: en Safari toca Compartir y luego «Agregar a inicio». Ábrela desde
          ese ícono, entra con tu cuenta y vuelve a <strong>Mi cuenta</strong> para activar los avisos. Necesita iOS 16.4 o posterior.
        </p>
      );
    }
    if (state.kind === "sin-soporte") return <p className={muted}>Este navegador no puede recibir avisos.</p>;
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className={warning}>No pudimos consultar tus recordatorios.</p>
        <button type="button" className={btnSecondary} onClick={() => { setState({ kind: "cargando" }); setVersion((v) => v + 1); }}>Reintentar</button>
      </div>
    );
  }

  const on = state.endpoint !== null;
  return (
    <div className="flex flex-col gap-3">
      <p className={`max-w-prose text-sm ${muted}`}>
        Un aviso al día, solo si tienes tarjetas por repasar y aún no cumples tu meta. Puede llegar unos minutos después de la hora.
      </p>
      <label className="flex w-fit flex-col gap-1.5 font-semibold">
        Hora del aviso (Perú)
        <select
          className={field}
          value={hour}
          disabled={busy}
          onChange={(e) => {
            const h = Number(e.target.value);
            setHour(h);
            if (on) void run(async () => (await changeHour(h), `Listo: te avisaremos a las ${hourLabel(h)}.`));
          }}
        >
          {HOURS.map((h) => (
            <option key={h} value={h}>{hourLabel(h)}</option>
          ))}
        </select>
      </label>
      {on ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnSecondary} disabled={busy} onClick={() => void run(async () => (await testPush(state.endpoint!), "Aviso enviado. Debería aparecer en unos segundos."))}>
            Enviar un aviso de prueba
          </button>
          <button type="button" className={btnSecondary} disabled={busy} onClick={() => void run(async () => (await disablePush(), "Recordatorios apagados en este dispositivo."))}>
            Apagar en este dispositivo
          </button>
        </div>
      ) : state.denied ? (
        <p className={warning}>Los avisos de Estudiora están bloqueados. Actívalos en los ajustes de tu teléfono o navegador y vuelve a esta pantalla.</p>
      ) : (
        <button
          type="button"
          className={`${btnPrimary} w-fit`}
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const r = await enablePush(state.publicKey, hour);
              return r === "ok" ? `Activados. Te avisaremos a las ${hourLabel(hour)}.` : "No se dio permiso para los avisos.";
            })
          }
        >
          Activar recordatorios en este dispositivo
        </button>
      )}
      <p role="status" className={message && !message.error ? "text-sm" : "sr-only"}>{message && !message.error ? message.text : ""}</p>
      {message?.error && <p role="alert" className="text-sm text-red-800 dark:text-red-300">{message.text}</p>}
    </div>
  );
}
