"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Notice } from "@/components/form";
import { api, ApiError } from "@/components/material/api";
import { GenerationProgress } from "@/components/generation/progress";
import { isRetrying, useGeneration } from "@/components/study/generation";
import { btnPrimary, btnSecondary, card, EmptyState, field, linkBtn, ListSkeleton, muted } from "@/components/study-ui";
import { DOMAIN_LABELS, domainLabel } from "@/lib/study/domains";
import { studyRoutine } from "@/lib/study/routine";

type Plan = {
  id: string;
  subject: string;
  domain: string;
  level: string;
  methodology_id: string;
  methods: { name?: string; techniques?: string[]; why?: string; exercise_formats?: string[]; topics?: string[]; focus?: string[] };
  rationale: string;
  confidence: number;
  fallback_used: boolean;
  edited_at: string | null;
  created_at: string;
};

const FORMAT_LABELS: Record<string, string> = {
  caso_clinico: "casos clínicos",
  problema: "problemas",
  completar_hueco: "completar huecos",
  definicion: "definiciones",
  opcion_multiple: "opción múltiple",
  demostracion_corta: "demostraciones cortas",
  predecir_salida: "predecir la salida",
  traduccion: "traducción",
  respuesta_abierta: "respuesta abierta",
  analisis_caso: "análisis de casos",
};
const formatLabel = (f: string) => FORMAT_LABELS[f] ?? f.replace(/_/g, " ");

/** Minúscula inicial dentro de una frase, salvo siglas ("ECG"). */
const lowerFirst = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLocaleLowerCase("es") + s.slice(1) : s);

/** Plan de estudio (DU-02): materia detectada, metodología recomendada y por qué; editable. */
export function PlanView({ courseId }: { courseId: string }) {
  const [plan, setPlan] = useState<Plan | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  const load = useCallback(async () => {
    try {
      setPlan(await api<Plan>(`/api/courses/${courseId}/plan`));
      setLoadError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setPlan(null);
      else setLoadError(e instanceof Error ? e.message : "No pudimos cargar el plan.");
    }
  }, [courseId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const gen = useGeneration(
    useCallback(() => {
      void load();
      router.refresh(); // el encabezado del curso muestra la metodología
    }, [load, router]),
    { courseId, kind: "plan" },
  );

  async function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const subject = String(form.get("subject") ?? "").trim();
    if (subject.length < 1 || subject.length > 200) {
      setSaveError("Escribe el nombre de la materia (máximo 200 caracteres).");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      setPlan(await api<Plan>(`/api/courses/${courseId}/plan`, {
        method: "PATCH",
        body: JSON.stringify({ subject, domain: form.get("domain") }),
      }));
      setEditing(false);
      router.refresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "No pudimos guardar el cambio.");
    } finally {
      setSaving(false);
    }
  }

  const generateButton = (label: string, secondary = false) => (
    <button
      type="button"
      className={secondary ? btnSecondary : btnPrimary}
      disabled={gen.running}
      onClick={() => void gen.start(`/api/courses/${courseId}/plan`)}
    >
      {gen.running ? "Analizando tu material…" : label}
    </button>
  );

  const status = (
    <>
      {gen.running && <GenerationProgress progress={gen.job?.progress ?? 0} what="tu plan de estudio" retrying={isRetrying(gen.job?.status, gen.job?.error_code)} job={gen.job} />}
      {gen.error && <Notice>{gen.error}</Notice>}
    </>
  );

  if (loadError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Notice>{loadError}</Notice>
        <button type="button" className={btnSecondary} onClick={() => void load()}>Reintentar</button>
      </div>
    );
  }
  if (plan === undefined) return <ListSkeleton label="Cargando el plan…" rows={2} />;

  if (plan === null) {
    return (
      <div className="flex flex-col gap-4">
        <EmptyState title="Aún no hay plan de estudio" action={generateButton("Generar plan con IA")}>
          La IA lee tu material, reconoce la materia y recomienda una metodología: por ejemplo, casos clínicos y repaso
          espaciado en medicina, o problemas resueltos paso a paso en matemática. Antes sube material en la pestaña{" "}
          <Link href={`/estudio/${courseId}/material`} className={linkBtn}>Material</Link>.
        </EmptyState>
        {status}
      </div>
    );
  }

  const techniques = plan.methods.techniques ?? [];
  const formats = plan.methods.exercise_formats ?? [];
  const topics = plan.methods.topics ?? [];
  const focus = plan.methods.focus ?? [];
  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="metodo" className={`${card} flex flex-col gap-3 p-5 sm:p-8`}>
        <h2 id="metodo" className="text-3xl font-extrabold">{plan.methods.name ?? "Metodología general"}</h2>
        <p className={muted}>
          Para {plan.subject}, {domainLabel(plan.domain).toLowerCase()}{plan.level ? `, nivel ${plan.level}` : ""}.
        </p>
        {plan.methods.why && <p className="max-w-prose text-lg">{plan.methods.why}</p>}
        {techniques.length > 0 && (
          <>
            <h3 className="mt-4 text-lg font-bold">Cómo vas a estudiar</h3>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-franja">
              {techniques.map((t) => <li key={t}>{t}</li>)}
            </ul>
          </>
        )}
        {formats.length > 0 && (
          <p className={`mt-1 ${muted}`}>
            Ejercicios y preguntas en formato de {formats.map(formatLabel).join(", ")}.
          </p>
        )}
      </section>

      <section aria-labelledby="rutina" className="flex flex-col gap-3">
        <h2 id="rutina" className="text-xl font-bold">Tu rutina para esta materia</h2>
        <ol className={`${card} divide-y divide-zinc-200 overflow-hidden dark:divide-zinc-700/70`}>
          {studyRoutine(plan.domain).map((s, i) => (
            <li key={s.title}>
              <Link href={`/estudio/${courseId}/${s.tab}`} className="flex items-baseline gap-4 px-5 py-4 transition-colors hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 dark:hover:bg-zinc-800">
                <span aria-hidden="true" className="w-4 text-lg font-extrabold tabular-nums text-blue-700 dark:text-blue-300">{i + 1}</span>
                <span className="flex flex-1 flex-col">
                  <span className="font-bold">{s.title}</span>
                  <span className={muted}>{s.detail}</span>
                </span>
                <span className={`whitespace-nowrap text-sm tabular-nums ${muted}`}>{s.minutes} min</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {(topics.length > 0 || focus.length > 0) && (
        <section aria-labelledby="temas" className="flex flex-col gap-3">
          <h2 id="temas" className="text-xl font-bold">Lo que encontramos en tu material</h2>
          {topics.length > 0 && (
            <div>
              <h3 className="font-semibold">Temas, en el orden en que conviene verlos</h3>
              <ol className="mt-2 flex list-decimal flex-col gap-1 pl-6 marker:font-semibold marker:text-zinc-500">
                {topics.map((t) => <li key={t}>{t}</li>)}
              </ol>
            </div>
          )}
          {focus.length > 0 && (
            <p className="max-w-prose">Se suele preguntar: {focus.map(lowerFirst).join(", ")}. Tus tarjetas le dan prioridad.</p>
          )}
        </section>
      )}

      <section aria-labelledby="porque" className="flex flex-col gap-2">
        <h2 id="porque" className="text-xl font-bold">Por qué este método</h2>
        <p className="max-w-prose">{plan.rationale || "Lo elegimos según el tipo de materia."}</p>
        {plan.fallback_used && !plan.edited_at && (
          <Notice>
            La IA no estuvo segura de qué materia es, así que usamos un método general. Corrige la materia abajo y el
            método se ajusta.
          </Notice>
        )}
        {plan.edited_at && <p className="text-zinc-600 dark:text-zinc-300">Corregiste la materia; el método se ajustó a tu elección.</p>}
      </section>

      <section aria-labelledby="corregir" className="flex flex-col gap-3">
        <h2 id="corregir" className="text-xl font-bold">¿No es tu materia?</h2>
        {editing ? (
          <form onSubmit={onSave} className="flex flex-col gap-3" noValidate>
            <div className="flex flex-col gap-1">
              <label htmlFor="subject" className="font-semibold">Materia</label>
              <input id="subject" name="subject" defaultValue={plan.subject} maxLength={200} required
                className={field} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="domain" className="font-semibold">Tipo de materia</label>
              <select id="domain" name="domain" defaultValue={plan.domain}
                className={field}>
                {Object.entries(DOMAIN_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            {saveError && <Notice>{saveError}</Notice>}
            <div className="flex gap-2">
              <button type="submit" className={btnPrimary} disabled={saving}>{saving ? "Guardando…" : "Guardar"}</button>
              <button type="button" className={btnSecondary} onClick={() => setEditing(false)}>Cancelar</button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnSecondary} onClick={() => setEditing(true)}>Corregir la materia</button>
            {generateButton("Volver a analizar el material", true)}
          </div>
        )}
        {status}
      </section>
    </div>
  );
}
