"use client";

import { useEffect, useRef, useState } from "react";
import { btnPrimary } from "@/components/study-ui";
import { GenerationProgress } from "@/components/generation/progress";
import { isRetrying, jobErrorMessage } from "@/components/study/generation";

type Props = {
  /** Ruta POST de generación, p. ej. /api/courses/{id}/mocks. */
  endpoint: string;
  label: string;
  /** Qué se está preparando, para el aviso de progreso ("tus ejercicios"). */
  what?: string;
  body?: Record<string, unknown>;
  /** Se llama cuando el trabajo termina bien. */
  onDone: (warnings: string[]) => void;
};

const POLL_MS = 2000;
const MAX_POLLS = 300; // 10 min

async function problemText(res: Response): Promise<string> {
  const p = (await res.json().catch(() => null)) as { title?: string; detail?: string } | null;
  return [p?.title, p?.detail].filter(Boolean).join(". ") || "No se pudo completar la acción.";
}

/** Pide generar con IA y sigue el trabajo (GET /api/jobs/{id}) hasta que termine. */
export function GenerateButton({ endpoint, label, what = "tu material de estudio", body, onDone }: Props) {
  const [progress, setProgress] = useState(0);
  const [retrying, setRetrying] = useState(false);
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
    setMsg("");
    setProgress(0);
    setRetrying(false);
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
      if (!res.ok) throw new Error(await problemText(res));
      const { job_id } = (await res.json()) as { job_id: string };
      for (let i = 0; i < MAX_POLLS && alive.current; i++) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        if (!alive.current) return;
        const jr = await fetch(`/api/jobs/${job_id}`);
        if (!jr.ok) throw new Error(await problemText(jr));
        const j = (await jr.json()) as { status: string; progress?: number; error_code: string | null; result: { created?: number; warnings?: string[]; duplicates?: number } | null };
        setProgress(j.progress ?? 0);
        setRetrying(isRetrying(j.status, j.error_code));
        if (j.status === "hecho") {
          const n = j.result?.created ?? 0;
          setMsg(n === 0 ? "No encontramos contenido nuevo en tu material. Prueba subiendo más." : `Listo: ${n} ${n === 1 ? "generado" : "generados"}.`);
          onDone(j.result?.warnings ?? []);
          return;
        }
        if (j.status === "error") throw new Error(jobErrorMessage(j.error_code));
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
      {busy && <GenerationProgress progress={progress} what={what} retrying={retrying} />}
      {msg && (
        <p role={isError ? "alert" : "status"} className={isError ? "text-red-800 dark:text-red-300" : "text-zinc-700 dark:text-zinc-300"}>
          {msg}
        </p>
      )}
    </div>
  );
}
