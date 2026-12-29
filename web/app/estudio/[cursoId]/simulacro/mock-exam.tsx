"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PracticeGenerator } from "@/components/practice/practice-generator";
import { usePractice } from "@/components/practice/use-practice";
import { btnPrimary, btnSecondary, card, EmptyState, field, linkBtn, ListSkeleton, muted, warning } from "@/components/study-ui";
import { apiJson, postJson, type ApiAttempt, type ApiCorrection, type ApiMock, type ApiMockSummary } from "@/lib/generation/client";
import { clearDraft, expiredAttempt, openAttempt, readDraft } from "./draft";
import { MockResults } from "./mock-results";
import { MockRunner } from "./mock-runner";

type View =
  | { kind: "loading" }
  | { kind: "intro" }
  | { kind: "running"; attemptId: string; endsAt: number }
  | { kind: "done"; correction: ApiCorrection; timedOut: boolean };

type History = { attempts: ApiAttempt[]; now: string };

const WARNINGS: Record<string, string> = {
  sin_examen_pasado: "No hay un examen pasado en tu material: usamos el formato habitual de la materia. Sube uno para que lo imite.",
  formato_examen_no_inferido: "No pudimos leer el formato de tu examen pasado y usamos el habitual de la materia.",
  menos_preguntas_de_las_pedidas: "Salieron menos preguntas de las pedidas: descartamos las que tu material no respaldaba.",
  examen_mas_largo_que_el_maximo: "Tu examen es más largo que el máximo de 60 preguntas; el tiempo se ajustó en proporción.",
};

const BANK = [
  { source: "errores", label: "Mis errores" },
  { source: "flojos", label: "Mis temas flojos" },
  { source: "mezcla", label: "Mezcla de todo" },
] as const;

const dateFmt = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" });
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export function MockExam({ cursoId }: { cursoId: string }) {
  const requested = useSearchParams().get("id");
  const { practice, reload } = usePractice(cursoId);
  const [view, setView] = useState<View>({ kind: "loading" });
  const [list, setList] = useState<ApiMockSummary[]>([]);
  const [mock, setMock] = useState<ApiMock | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const open = useCallback(async (id: string) => {
    const [m, h] = await Promise.all([
      apiJson<ApiMock>(`/api/mocks/${id}`),
      // El historial es una ayuda: sin él, el simulacro se puede hacer igual.
      apiJson<History>(`/api/mocks/${id}/attempts`).catch(() => null),
    ]);
    setMock(m);
    setHistory(h);
  }, []);

  const load = useCallback(
    async (prefer?: string | null) => {
      try {
        const { mocks } = await apiJson<{ mocks: ApiMockSummary[] }>(`/api/courses/${cursoId}/mocks`);
        setList(mocks);
        const id = mocks.find((m) => m.id === prefer)?.id ?? mocks[0]?.id;
        if (id) await open(id);
        setError("");
      } catch (e) {
        setError(message(e, "No se pudo cargar el simulacro."));
      }
      setView((v) => (v.kind === "loading" ? { kind: "intro" } : v));
    },
    [cursoId, open],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(requested);
  }, [load, requested]);

  /** Ejecuta una acción con aviso de error y botones bloqueados mientras dura. */
  async function act(fallback: string, fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
      setError("");
    } catch (e) {
      setError(message(e, fallback));
    } finally {
      setBusy(false);
    }
  }

  const start = (m: ApiMock) =>
    act("No se pudo empezar el simulacro.", async () => {
      const a = await apiJson<{ id: string }>(`/api/mocks/${m.id}/attempts`, { method: "POST" });
      setView({ kind: "running", attemptId: a.id, endsAt: Date.now() + m.time_limit_min * 60_000 });
    });

  // Al retomar se vuelve a preguntar la hora al servidor: la página pudo quedar abierta un buen rato.
  const resume = (m: ApiMock) =>
    act("No se pudo retomar el simulacro.", async () => {
      const h = await apiJson<History>(`/api/mocks/${m.id}/attempts`);
      setHistory(h);
      const a = openAttempt(h.attempts, m.time_limit_min, h.now);
      if (!a) throw new Error("A ese intento se le acabó el tiempo.");
      setView({ kind: "running", attemptId: a.id, endsAt: Date.now() + a.leftMs });
    });

  /** Se cerró la página y venció el plazo: las respuestas siguen en este navegador y aún se pueden entregar. */
  const submitLate = (attemptId: string) =>
    act("No se pudieron enviar tus respuestas.", async () => {
      const correction = await postJson<ApiCorrection>(`/api/attempts/${attemptId}`, { answers: readDraft(attemptId).answers }, "PUT");
      clearDraft(attemptId);
      setView({ kind: "done", correction, timedOut: true });
    });

  const review = (attemptId: string) =>
    act("No se pudo abrir la corrección.", async () => {
      setView({ kind: "done", correction: await apiJson<ApiCorrection>(`/api/attempts/${attemptId}`), timedOut: false });
    });

  const fromBank = (source: string) =>
    act("No se pudo armar el simulacro.", async () => {
      const { id } = await postJson<{ id: string }>(`/api/courses/${cursoId}/mocks/from-bank`, { source, count: 20 });
      await load(id);
    });

  const finish = useCallback((correction: ApiCorrection, timedOut: boolean) => setView({ kind: "done", correction, timedOut }), []);

  if (view.kind === "loading") return <ListSkeleton label="Cargando simulacro…" rows={1} />;
  if (view.kind === "running" && mock) return <MockRunner mock={mock} attemptId={view.attemptId} endsAt={view.endsAt} onDone={finish} onExit={() => { setView({ kind: "intro" }); void load(mock.id); }} />;
  if (view.kind === "done") {
    return (
      <MockResults
        correction={view.correction}
        courseId={cursoId}
        timedOut={view.timedOut}
        onBack={() => {
          setView({ kind: "intro" });
          void reload();
          void load(mock?.id);
        }}
      />
    );
  }

  const errorLine = error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>;
  const generator = (label: string) => <PracticeGenerator cursoId={cursoId} kind="mock" label={label} quiet={!!mock} practice={practice} onDone={() => void load()} />;
  const past = history?.attempts.filter((a) => a.submitted_at) ?? [];
  const pending = mock && history ? openAttempt(history.attempts, mock.time_limit_min, history.now) : null;

  const unsent = mock && history && !pending ? expiredAttempt(history.attempts, mock.time_limit_min, history.now) : null;

  const bank = (
    <section aria-labelledby="sin-ia" className="flex flex-col gap-3">
      <h3 id="sin-ia" className="text-xl font-bold">Practicar con preguntas que ya tienes</h3>
      <p className={muted}>Se arma al momento y no usa la IA.</p>
      <div className="flex flex-wrap gap-3">
        {BANK.map((b) => <button key={b.source} type="button" className={btnSecondary} disabled={busy} onClick={() => void fromBank(b.source)}>{b.label}</button>)}
      </div>
    </section>
  );

  return (
    <div className="flex flex-col gap-10">
      {errorLine}
      {!mock ? (
        <>
        {/* Sin ninguno hecho, ya hay preguntas para uno: no hace falta esperar a la IA. */}
        {(practice?.questions ?? 0) >= 3 && bank}
        <EmptyState title="Aún no hay simulacros" action={generator("Generar simulacro")}>
          Sube un examen pasado para imitar su formato; si no hay, usaremos tu material y la metodología de la materia.
        </EmptyState>
        </>
      ) : (
        <>
          <section aria-label="Simulacro elegido" className={`${card} flex flex-col gap-5 p-5 sm:p-8`}>
            {list.length > 1 && (
              <label className="flex items-center gap-3 font-semibold">
                Simulacro
                <select value={mock.id} disabled={busy} onChange={(e) => void act("No se pudo abrir el simulacro.", () => open(e.target.value))} className={`${field} w-auto min-w-0 flex-1`}>
                  {list.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
                </select>
              </label>
            )}
            <h3 className="font-serif text-2xl font-semibold">{mock.title}</h3>
            <p className={muted}>Tienes {mock.time_limit_min} minutos para {mock.questions.length} {mock.questions.length === 1 ? "pregunta" : "preguntas"}. Si se acaba el tiempo, se envía lo que hayas respondido.</p>
            {mock.warnings.length > 0 && (
              <ul role="note" className={`${warning} flex flex-col gap-1`}>
                {mock.warnings.map((w) => <li key={w}>{WARNINGS[w] ?? w}</li>)}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {pending && <button type="button" className={btnPrimary} disabled={busy} onClick={() => void resume(mock)}>Retomar donde quedaste</button>}
              <button type="button" className={pending ? btnSecondary : btnPrimary} onClick={() => void start(mock)} disabled={busy || mock.questions.length === 0}>
                {busy ? "Preparando…" : pending || past.length > 0 ? "Empezar de nuevo" : "Empezar"}
              </button>
              {pending && <p className={`text-sm ${muted}`}>Tus respuestas están guardadas, pero el reloj sigue corriendo.</p>}
            </div>
            {unsent && (
              <div role="note" className={`${warning} flex flex-col items-start gap-3`}>
                <p>Se acabó el tiempo de tu último intento, pero {unsent.answered === 1 ? "la pregunta que respondiste sigue guardada" : `las ${unsent.answered} preguntas que respondiste siguen guardadas`}. Entrégalo para ver la corrección.</p>
                <button type="button" className={btnSecondary} disabled={busy} onClick={() => void submitLate(unsent.id)}>Entregar lo que respondí</button>
              </div>
            )}
            {past.length > 0 && (
              <div className="flex flex-col gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-700">
                <h4 className="font-bold">Tus intentos</h4>
                <ul className="flex flex-col gap-1">
                  {past.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-x-3">
                      <span className="font-semibold">{dateFmt.format(new Date(a.submitted_at!))}</span>
                      <span>{a.max_score ? `${a.score ?? 0} de ${a.max_score} en opción múltiple` : "Autoevaluado"}{a.late && ", fuera de tiempo"}</span>
                      <button type="button" disabled={busy} className={`${linkBtn} py-1`} onClick={() => void review(a.id)}>
                        Ver corrección<span className="sr-only"> del {dateFmt.format(new Date(a.submitted_at!))}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {bank}

          <section aria-labelledby="otro" className="flex flex-col gap-3">
            <h3 id="otro" className="text-xl font-bold">Crear uno nuevo con IA</h3>
            {generator("Generar otro simulacro")}
          </section>
        </>
      )}
    </div>
  );
}
