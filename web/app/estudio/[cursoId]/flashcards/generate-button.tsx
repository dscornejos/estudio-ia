"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GenerationProgress } from "@/components/generation/progress";
import { CountSelect } from "@/components/generation/count-select";
import { activeJob } from "@/lib/generation/client";
import { isRetrying, jobErrorMessage } from "@/components/study/generation";
import { btnPrimary } from "@/components/study-ui";

const POLL_MS = 2000;
const COUNTS = [10, 20, 40];

type Job = { status: string; progress: number; result: { created?: number; discarded?: number; duplicates?: number } | null; error_code: string | null };

/** Pide tarjetas a la IA (202 + job) y sigue el trabajo con polling hasta que termina. */
export function GenerateButton({ courseId, label = "Generar flashcards" }: { courseId: string; label?: string }) {
  const router = useRouter();
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [count, setCount] = useState(20);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Si ya había una generación en marcha (p. ej. tras recargar), se retoma su progreso.
  useEffect(() => {
    let cancelled = false;
    void activeJob(courseId, "flashcards").then((id) => {
      if (!id || cancelled) return;
      setBusy(true);
      setJobId(id);
    });
    return () => {
      cancelled = true;
    };
  }, [courseId]);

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
        setRetrying(isRetrying(job.status, job.error_code));
        if (job.status === "hecho") {
          const n = job.result?.created ?? 0;
          const dup = job.result?.duplicates ?? 0;
          setMessage({
            ok: true,
            text:
              n > 0
                ? `${n === 1 ? "Se creó 1 tarjeta nueva" : `Se crearon ${n} tarjetas nuevas`}${dup > 0 ? ` (omitimos ${dup} muy parecidas a otras)` : ""}.`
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
          setMessage({ ok: false, text: jobErrorMessage(job.error_code) });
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
    setRetrying(false);
    try {
      const res = await fetch(`/api/courses/${courseId}/flashcards`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ count }),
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
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btnPrimary} onClick={start} disabled={busy}>
          {busy ? "Generando…" : label}
        </button>
        <CountSelect value={count} options={COUNTS} disabled={busy} onChange={setCount} />
      </div>
      {busy && <GenerationProgress progress={progress} what="tus flashcards" retrying={retrying} />}
      <p role={message?.ok === false ? "alert" : "status"} className="text-sm">
        {busy ? "" : (message?.text ?? "")}
      </p>
    </div>
  );
}
