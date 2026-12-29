"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GenerationProgress } from "@/components/generation/progress";
import { CountSelect } from "@/components/generation/count-select";
import { MathText } from "@/components/math-text";
import { activeJob, apiJson, type ApiItem } from "@/lib/generation/client";
import { cardsMessage, type CardsResult } from "@/lib/generation/messages";
import { isRetrying, jobErrorMessage } from "@/components/study/generation";
import { btnPrimary, btnSecondary, card, linkBtn, muted } from "@/components/study-ui";

const POLL_MS = 2000;
/** En pausa por cuota no hace falta preguntar cada dos segundos. */
const PAUSED_POLL_MS = 20_000;
const COUNTS = [10, 20, 40];

type Job = { id: string; status: string; progress: number; result: CardsResult | null; error_code: string | null; resume_at?: string | null };
type LiveCard = Pick<ApiItem, "id" | "front" | "back">;

/** Pide tarjetas a la IA (202 + job), sigue el trabajo con polling y las muestra a medida que se crean. */
export function GenerateButton({ courseId, label = "Generar flashcards", reviewing = false }: {
  courseId: string;
  label?: string;
  /** Hay un repaso en pantalla: al terminar no se recarga solo, para no reiniciarlo. */
  reviewing?: boolean;
}) {
  const router = useRouter();
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [count, setCount] = useState(20);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [cards, setCards] = useState<LiveCard[]>([]);
  /** Tarjetas nuevas que el repaso en pantalla aún no incluye. */
  const [fresh, setFresh] = useState(false);
  const [wake, setWake] = useState(0);
  const seen = useRef(0);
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
    async function showNew(created: number) {
      if (created <= seen.current) return;
      const r = await apiJson<{ items: LiveCard[] }>(`/api/courses/${courseId}/items?type=flashcard&limit=50&job_id=${jobId}`).catch(() => null);
      if (!r || cancelled) return;
      seen.current = created;
      setCards(r.items);
      setFresh(true);
    }
    async function tick() {
      let wait = POLL_MS;
      try {
        const res = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const job = (await res.json()) as Job;
        if (cancelled) return;
        setProgress(job.progress ?? 0);
        setRetrying(isRetrying(job.status, job.error_code));
        setJob(job);
        if (job.resume_at && job.error_code === "llm_quota_day") wait = PAUSED_POLL_MS;
        await showNew(job.result?.created ?? 0);
        if (cancelled) return;
        if (job.status === "hecho") {
          setMessage({ ok: true, text: cardsMessage(job.result) });
          setBusy(false);
          setJobId(null);
          if (!reviewing) {
            setFresh(false);
            router.refresh();
          }
          return;
        }
        if (job.status === "error") {
          setMessage({ ok: job.error_code === "cancelado", text: jobErrorMessage(job.error_code) });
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
      timer.current = setTimeout(tick, wait);
    }
    timer.current = setTimeout(tick, wake ? 300 : POLL_MS);
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [jobId, router, courseId, reviewing, wake]);

  async function start() {
    setBusy(true);
    setMessage(null);
    setProgress(0);
    setRetrying(false);
    setJob(null);
    setCards([]);
    setFresh(false);
    setWake(0);
    seen.current = 0;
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
        <button type="button" className={reviewing ? btnSecondary : btnPrimary} onClick={start} disabled={busy}>
          {busy ? "Generando…" : label}
        </button>
        {!busy && (
          <button type="button" className={`${linkBtn} min-h-11 px-1`} aria-expanded={open} aria-controls="opciones-tarjetas" onClick={() => setOpen((v) => !v)}>
            {open ? "Ocultar" : "Opciones"}
          </button>
        )}
      </div>
      <div id="opciones-tarjetas" hidden={!open || busy} className={`${card} animate-fade-up self-start p-4`}>
        <CountSelect value={count} options={COUNTS} disabled={busy} onChange={setCount} />
      </div>
      {!busy && <p className={`text-sm ${muted}`}>{count} tarjetas de todo el material.</p>}
      {busy && <GenerationProgress progress={progress} what="tus flashcards" retrying={retrying} job={job} onChange={() => setWake((n) => n + 1)} />}
      <p role={message?.ok === false ? "alert" : "status"} className="text-sm">
        {busy ? "" : (message?.text ?? "")}
      </p>
      {!busy && message?.ok === false && (
        <p className="text-sm">
          Para no quedarte sin estudiar: <Link href={`/estudio/${courseId}/flashcards/mazo`} className={linkBtn}>escribe tarjetas</Link>{" o "}
          <Link href={`/estudio/${courseId}/flashcards/importar`} className={linkBtn}>impórtalas</Link>.
        </p>
      )}
      {cards.length > 0 && (busy || fresh) && (
        <section aria-labelledby="nuevas" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 id="nuevas" className="text-lg font-bold" aria-live="polite">
              {busy && job?.result?.requested ? `${cards.length} de ${job.result.requested} tarjetas listas` : `Tarjetas nuevas (${cards.length})`}
            </h3>
            {fresh && (
              <button
                type="button"
                className={btnSecondary}
                onClick={() => {
                  setFresh(false);
                  router.refresh();
                }}
              >
                {reviewing ? "Sumarlas al repaso" : "Empezar a repasarlas"}
              </button>
            )}
          </div>
          {/* Al terminar se oculta la lista: verla arruinaría el repaso. */}
          {busy && <ul className="flex flex-col gap-2">
            {cards.map((c) => (
              <li key={c.id} className={`${card} animate-fade-up overflow-hidden`}>
                <details>
                  <summary className="cursor-pointer whitespace-pre-line px-4 py-3 font-serif text-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500"><MathText text={c.front} /></summary>
                  <p className="whitespace-pre-line px-4 pb-4 font-serif text-zinc-700 dark:text-zinc-200"><MathText text={c.back ?? ""} /></p>
                </details>
              </li>
            ))}
          </ul>}
        </section>
      )}
    </div>
  );
}
