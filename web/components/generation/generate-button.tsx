"use client";

import { useEffect, useRef, useState } from "react";
import { btnPrimary } from "@/components/study-ui";

type Props = {
  /** Ruta POST de generación, p. ej. /api/courses/{id}/mocks. */
  endpoint: string;
  label: string;
  body?: Record<string, unknown>;
  /** Se llama cuando el trabajo termina bien. */
  onDone: (warnings: string[]) => void;
};

const ERRORS: Record<string, string> = {
  sin_texto: "El material no tiene texto legible. Sube una versión con texto seleccionable.",
  sin_items: "La IA no logró armar nada útil con el material. Prueba con más material o con otro tema.",
  llm_budget_exceeded: "Alcanzaste el tope mensual de generación con IA. Se renueva el primer día del mes.",
  llm_not_configured: "La generación con IA aún no está activada en este servicio.",
  db_unavailable: "El servicio no respondió. Inténtalo de nuevo en unos minutos.",
  abandonado: "La generación se interrumpió. Inténtalo de nuevo.",
};
const POLL_MS = 2000;
const MAX_POLLS = 300; // 10 min

async function problemText(res: Response): Promise<string> {
  const p = (await res.json().catch(() => null)) as { title?: string; detail?: string } | null;
  return [p?.title, p?.detail].filter(Boolean).join(". ") || "No se pudo completar la acción.";
}

/** Pide generar con IA y sigue el trabajo (GET /api/jobs/{id}) hasta que termine. */
export function GenerateButton({ endpoint, label, body, onDone }: Props) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [isError, setIsError] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function run() {
    setBusy(true);
    setIsError(false);
    setMsg("Generando con IA… puede tardar un par de minutos.");
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
      if (!res.ok) throw new Error(await problemText(res));
      const { job_id } = (await res.json()) as { job_id: string };
      for (let i = 0; i < MAX_POLLS && alive.current; i++) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        if (!alive.current) return;
        const jr = await fetch(`/api/jobs/${job_id}`);
        if (!jr.ok) throw new Error(await problemText(jr));
        const j = (await jr.json()) as { status: string; error_code: string | null; result: { created?: number; warnings?: string[] } | null };
        if (j.status === "hecho") {
          setMsg(`Listo: ${j.result?.created ?? 0} generados.`);
          onDone(j.result?.warnings ?? []);
          return;
        }
        if (j.status === "error") throw new Error(ERRORS[j.error_code ?? ""] ?? "La generación falló. Inténtalo de nuevo.");
      }
      if (alive.current) throw new Error("Está tardando más de lo normal. Vuelve a esta página en unos minutos.");
    } catch (e) {
      if (!alive.current) return;
      setIsError(true);
      setMsg(e instanceof Error ? e.message : "No se pudo completar la acción.");
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button type="button" className={`${btnPrimary} self-start`} onClick={run} disabled={busy} aria-busy={busy}>
        {busy ? "Generando…" : label}
      </button>
      {msg && (
        <p role={isError ? "alert" : "status"} className={isError ? "text-red-800 dark:text-red-300" : "text-zinc-700 dark:text-zinc-300"}>
          {msg}
        </p>
      )}
    </div>
  );
}
