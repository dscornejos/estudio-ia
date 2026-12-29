"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/components/material/api";
import { activeJob } from "@/lib/generation/client";

export type JobState = {
  id: string;
  kind: string;
  status: "pendiente" | "en_curso" | "hecho" | "error";
  progress?: number;
  result_ref: string | null;
  result: { created: number; discarded: number; warnings: string[]; pages_without_text: number; duplicates?: number } | null;
  error_code: string | null;
  resume_at?: string | null;
};

const JOB_ERRORS: Record<string, string> = {
  sin_texto: "Tu material no tiene texto que la IA pueda leer. Sube apuntes o PDF con texto seleccionable.",
  sin_items: "La IA no encontró en tu material frases que respalden las preguntas. Prueba con más material.",
  sin_tema: "Ese tema ya no existe. Elige otro.",
  llm_budget_exceeded: "Alcanzaste el tope mensual de generación con IA. Se renueva el primer día del mes.",
  llm_not_configured: "La generación con IA aún no está activada en este servidor.",
  llm_quota_day: "La IA alcanzó su límite de uso de hoy. Se renueva cada madrugada; mientras tanto puedes repasar lo que ya tienes.",
  llm_rate_limited: "La IA llegó a su límite de uso por ahora. Espera un rato e inténtalo de nuevo; tu material está a salvo.",
  llm_interrupted: "La respuesta de la IA se cortó. Inténtalo de nuevo en unos minutos.",
  cancelado: "Cancelaste la generación. Lo que ya se había creado se conserva.",
  llm_unavailable: "El servicio de IA está saturado. Inténtalo de nuevo en unos minutos.",
  llm_refusal: "La IA no pudo generar contenido con este material.",
  db_unavailable: "El servicio no respondió. Inténtalo de nuevo en unos minutos.",
  abandonado: "La generación se interrumpió varias veces. Inténtalo de nuevo más tarde.",
};

/** Trabajo en cola tras un fallo pasajero de la IA: se reintenta solo. */
export function isRetrying(status: string | undefined, code: string | null | undefined): boolean {
  return status === "pendiente" && !!code;
}

/** Mensaje para la persona según el código estable del trabajo (nunca muestra detalles internos). */
export function jobErrorMessage(code: string | null): string {
  return (code && JOB_ERRORS[code]) || "No pudimos terminar la generación. Inténtalo de nuevo en unos minutos.";
}

/**
 * Lanza una generación (POST que responde 202 {job_id}) y consulta GET /api/jobs/{id} hasta que
 * termina. `onDone` recibe el trabajo terminado para recargar los datos.
 */
export function useGeneration(onDone: (job: JobState) => void, resume?: { courseId: string; kind: "plan" }) {
  const [job, setJob] = useState<JobState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  // Si ya había una generación en marcha (p. ej. tras recargar), se retoma su progreso.
  const resumeId = resume?.courseId;
  const resumeKind = resume?.kind;
  useEffect(() => {
    if (!resumeId || !resumeKind) return;
    let cancelled = false;
    void activeJob(resumeId, resumeKind).then((id) => {
      if (id && !cancelled) setJob((cur) => cur ?? { id, kind: resumeKind, status: "en_curso", result_ref: null, result: null, error_code: null });
    });
    return () => {
      cancelled = true;
    };
  }, [resumeId, resumeKind]);

  const running = !!job && (job.status === "pendiente" || job.status === "en_curso");
  useEffect(() => {
    if (!job || !running) return;
    const t = setTimeout(async () => {
      try {
        const next = await api<JobState>(`/api/jobs/${job.id}`);
        setJob(next);
        if (next.status === "hecho") done.current(next);
        if (next.status === "error") setError(jobErrorMessage(next.error_code));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Perdimos la conexión con el servidor.");
        setJob(null);
      }
    }, 2500);
    return () => clearTimeout(t);
  }, [job, running]);

  const start = useCallback(async (path: string, body?: unknown) => {
    setError(null);
    setStarting(true);
    try {
      const r = await api<{ job_id: string }>(path, { method: "POST", body: JSON.stringify(body ?? {}) });
      setJob({ id: r.job_id, kind: "", status: "pendiente", result_ref: null, result: null, error_code: null });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos iniciar la generación.");
    } finally {
      setStarting(false);
    }
  }, []);

  /** Sigue un trabajo que ya estaba en marcha. */
  const follow = useCallback((id: string) => {
    setJob((cur) => cur ?? { id, kind: "", status: "en_curso", result_ref: null, result: null, error_code: null });
  }, []);

  return { job, running: running || starting, error, start, follow };
}
