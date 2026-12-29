"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { btnPrimary, EmptyState, ListSkeleton, muted } from "@/components/study-ui";
import { apiJson, postJson, setHidden, type ApiError } from "@/lib/generation/client";
import { ExerciseCard } from "./exercise-card";

const MIN_FOR_MOCK = 3;

const dayFmt = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", timeZone: "America/Lima" });

/** Lo que se falló en ejercicios y simulacros. Sale al acertarlo dos veces con dos días de por medio. */
export function ErrorNotebook({ cursoId, onChange }: { cursoId: string; onChange: () => void }) {
  const [data, setData] = useState<{ errors: ApiError[]; total: number } | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const router = useRouter();

  useEffect(() => {
    apiJson<{ errors: ApiError[]; total: number }>(`/api/courses/${cursoId}/errors`)
      .then(setData)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "No se pudo cargar tu cuaderno."));
  }, [cursoId]);

  async function hide(id: string) {
    try {
      await setHidden(id, true);
      setData((d) => d && { errors: d.errors.filter((e) => e.item.id !== id), total: d.total - 1 });
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo ocultar.");
    }
  }

  async function mock() {
    setCreating(true);
    try {
      const { id } = await postJson<{ id: string }>(`/api/courses/${cursoId}/mocks/from-bank`, { source: "errores", count: 20 });
      router.push(`/estudio/${cursoId}/simulacro?id=${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo armar el simulacro.");
      setCreating(false);
    }
  }

  const errorLine = error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>;
  if (!data) return errorLine || <ListSkeleton label="Cargando tu cuaderno…" />;
  if (data.errors.length === 0) {
    return (
      <EmptyState title="Tu cuaderno está vacío">
        Lo que falles en ejercicios y simulacros aparecerá aquí para repetirlo hasta que te salga.
      </EmptyState>
    );
  }
  const due = data.errors.filter((e) => e.due);
  const later = data.errors.filter((e) => !e.due);
  return (
    <div className="flex flex-col gap-4">
      <p>
        Repite cada pregunta sin mirar la solución. Sale del cuaderno cuando la aciertas dos veces con dos días de diferencia.
      </p>
      {data.total >= MIN_FOR_MOCK && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btnPrimary} disabled={creating} onClick={() => void mock()}>{creating ? "Preparando…" : "Hacer un simulacro con mis errores"}</button>
          <span className={`text-sm ${muted}`}>No usa la IA.</span>
        </div>
      )}
      {errorLine}
      {due.length > 0 ? (
        <ol className="flex flex-col gap-4">
          {due.map((e, i) => (
            <ExerciseCard
              key={e.item.id}
              item={e.item}
              courseId={cursoId}
              number={i + 1}
              note={`${e.fails === 1 ? "Fallada 1 vez" : `Fallada ${e.fails} veces`}${e.recovering ? ". La última vez acertaste: confírmalo" : e.sure ? ". Estabas seguro de tu respuesta" : ""}`}
              onHide={() => void hide(e.item.id)}
              onAnswered={onChange}
            />
          ))}
        </ol>
      ) : (
        <p>Por hoy no te toca repetir ninguna.</p>
      )}
      {later.length > 0 && (
        <p className={`text-sm ${muted}`}>
          {later.length === 1 ? "1 pregunta vuelve" : `${later.length} preguntas vuelven`} a partir del {dayFmt.format(new Date(later[0].due_at))}.
        </p>
      )}
    </div>
  );
}
