"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GenerationProgress } from "@/components/generation/progress";
import { btnPrimary } from "@/components/study-ui";

const ERRORS: Record<string, string> = {
  sin_texto: "El material no tiene texto legible.",
  sin_items: "La IA no encontró contenido suficiente para tarjetas.",
  llm_budget_exceeded: "Alcanzaste el tope mensual de generación con IA.",
  llm_not_configured: "La generación con IA no está configurada todavía.",
  db_unavailable: "Servicio ocupado. Inténtalo de nuevo en un momento.",
  abandonado: "La generación se interrumpió. Inténtalo de nuevo.",
};
const POLL_MS = 2000;

type Job = { status: string; progress: number; result: { created?: number; discarded?: number; duplicates?: number } | null; error_code: string | null };

/** Pide tarjetas a la IA (202 + job) y sigue el trabajo con polling hasta que termina. */
export function GenerateButton({ courseId, label = "Generar flashcards" }: { courseId: string; label?: string }) {
  const router = useRouter();
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    async function tick() {
      try {
        const res = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const job = (await res.json()) as Job;
        if (cancelled) return;
        setProgress(job.progress ?? 0);
        if (job.status === "hecho") {
          const n = job.result?.created ?? 0;
          const dup = job.result?.duplicates ?? 0;
          setMessage({
            ok: true,
            text:
              n > 0
                ? `Se crearon ${n} tarjetas nuevas${dup > 0 ? ` (omitimos ${dup} muy parecidas a otras)` : ""}.`
                : dup > 0
                  ? "No hay tarjetas nuevas: lo que encontramos ya lo tenías. Sube más material para cubrir otros temas."
                  : "No se crearon tarjetas nuevas.",
          });
          setBusy(false);
          setJobId(null);
          router.refresh();
          return;
        }
        if (job.status === "error") {
          setMessage({ ok: false, text: (job.error_code && ERRORS[job.error_code]) || "No se pudieron generar las tarjetas." });
          setBusy(false);
          setJobId(null);
          return;
        }
      } catch {
        if (cancelled) return;
        setMessage({ ok: false, text: "Perdimos la conexión con el trabajo. Recarga la página para ver si terminó." });
        setBusy(false);
        setJobId(null);
        return;
      }
      timer.current = setTimeout(tick, POLL_MS);
    }
    timer.current = setTimeout(tick, POLL_MS);
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [jobId, router]);

  async function start() {
    setBusy(true);
    setMessage(null);
    setProgress(0);
    try {
      const res = await fetch(`/api/courses/${courseId}/flashcards`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ count: 20 }),
      });
      const body = (await res.json().catch(() => ({}))) as { job_id?: string; title?: string; detail?: string };
      if (res.status === 202 && body.job_id) {
        setJobId(body.job_id);
        return;
      }
      setMessage({ ok: false, text: [body.title, body.detail].filter(Boolean).join(". ") || "No se pudo iniciar la generación." });
    } catch {
      setMessage({ ok: false, text: "No se pudo iniciar la generación. Revisa tu conexión." });
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <button type="button" className={`${btnPrimary} self-start`} onClick={start} disabled={busy}>
        {busy ? "Generando…" : label}
      </button>
      {busy && <GenerationProgress progress={progress} what="tus flashcards" />}
      <p role={message?.ok === false ? "alert" : "status"} className="text-sm">
        {busy ? "" : (message?.text ?? "")}
      </p>
    </div>
  );
}
