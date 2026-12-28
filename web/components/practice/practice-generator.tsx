"use client";

import { useState } from "react";
import { GenerateButton } from "@/components/generation/generate-button";
import type { ApiPractice } from "@/lib/generation/client";
import { callsFor } from "@/lib/study/core/cost";

/** Igual que en la base (create_bank_mock y practiceContext). */
const WEAK_BELOW = 0.7;

const selectCls = "max-w-full rounded-md border border-zinc-400 px-2 py-2 dark:bg-zinc-900";

type Props = {
  cursoId: string;
  kind: "exercises" | "mock";
  label: string;
  practice: ApiPractice | null;
  onDone: () => void;
};

/** Generar ejercicios o un simulacro eligiendo tema, dificultad y si copia el examen pasado. */
export function PracticeGenerator({ cursoId, kind, label, practice, onDone }: Props) {
  const [focus, setFocus] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [likeExam, setLikeExam] = useState(false);
  const mock = kind === "mock";
  const canCopy = mock && !!practice?.has_past_exam;
  const copying = canCopy && likeExam;
  const weak = (practice?.topics ?? []).some((t) => t.strength !== null && t.strength < WEAK_BELOW);

  return (
    <GenerateButton
      endpoint={`/api/courses/${cursoId}/${mock ? "mocks" : "exercises"}`}
      label={label}
      what={mock ? "tu simulacro" : "tus ejercicios"}
      resume={{ courseId: cursoId, kind }}
      counts={mock ? [10, 20, 40] : [5, 10, 20]}
      hideCount={copying}
      params={{
        focus: focus === "flojos" ? "flojos" : undefined,
        topic_id: focus && focus !== "flojos" ? focus : undefined,
        difficulty: difficulty || undefined,
        like_exam: copying || undefined,
      }}
      options={({ count, busy }) => (
        <div className="flex flex-col gap-2 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex max-w-full items-center gap-2">
              Temas
              <select value={focus} disabled={busy} onChange={(e) => setFocus(e.target.value)} className={selectCls}>
                <option value="">{canCopy ? "Los del examen pasado" : "Todo el material"}</option>
                {weak && <option value="flojos">Más de mis temas flojos</option>}
                {(practice?.topics ?? []).map((t) => <option key={t.id} value={t.id}>Solo {t.name}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2">
              Dificultad
              <select value={difficulty} disabled={busy} onChange={(e) => setDifficulty(e.target.value)} className={selectCls}>
                <option value="">{canCopy ? "La del examen" : "Automática"}</option>
                <option value="basico">Fácil</option>
                <option value="intermedio">Media</option>
                <option value="avanzado">Difícil</option>
              </select>
            </label>
          </div>
          {canCopy && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={likeExam} disabled={busy} onChange={(e) => setLikeExam(e.target.checked)} />
              Tantas preguntas como el examen pasado
            </label>
          )}
          <p className="text-zinc-600 dark:text-zinc-400">
            {copying ? "Usa hasta 7 consultas a la IA, según lo largo que sea el examen." : `Usa ${callsFor(count) === 1 ? "1 consulta" : `${callsFor(count)} consultas`} a la IA${canCopy ? ", y una más la primera vez que lee el examen" : ""}.`}
          </p>
        </div>
      )}
      onDone={onDone}
    />
  );
}
