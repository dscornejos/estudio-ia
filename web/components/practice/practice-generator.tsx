"use client";

import { useState } from "react";
import { GenerateButton } from "@/components/generation/generate-button";
import type { ApiPractice } from "@/lib/generation/client";
import { field, muted } from "@/components/styles";
import { callsFor } from "@/lib/study/core/cost";
import { DIFFICULTY_NAMES } from "@/lib/study/learner/labels";

/** Igual que en la base (create_bank_mock y practiceContext). */
const WEAK_BELOW = 0.7;

const selectCls = `${field} w-auto min-w-0 max-w-full`;

type Props = {
  cursoId: string;
  kind: "exercises" | "mock";
  label: string;
  practice: ApiPractice | null;
  /** Ya hay algo que practicar en la pantalla: el botón pasa a segundo plano. */
  quiet?: boolean;
  onDone: () => void;
};

/** Generar ejercicios o un simulacro eligiendo tema, dificultad y si copia el examen pasado. */
export function PracticeGenerator({ cursoId, kind, label, practice, quiet, onDone }: Props) {
  const [focus, setFocus] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [likeExam, setLikeExam] = useState(false);
  const mock = kind === "mock";
  const canCopy = mock && !!practice?.has_past_exam;
  const copying = canCopy && likeExam;
  // Con examen pasado manda la dificultad del examen; sin él, la que le conviene al estudiante.
  const level = canCopy ? null : (practice?.level ?? null);
  const weak = (practice?.topics ?? []).some((t) => t.strength !== null && t.strength < WEAK_BELOW);

  const chosen = practice?.topics.find((t) => t.id === focus)?.name;
  const topicName = focus === "flojos" ? "tus temas flojos" : (chosen ?? (canCopy ? "los temas del examen pasado" : "todo el material"));

  return (
    <GenerateButton
      endpoint={`/api/courses/${cursoId}/${mock ? "mocks" : "exercises"}`}
      label={label}
      quiet={quiet}
      what={mock ? "tu simulacro" : "tus ejercicios"}
      resume={{ courseId: cursoId, kind }}
      counts={mock ? [10, 20, 40] : [5, 10, 20]}
      hideCount={copying}
      params={{
        focus: focus === "flojos" ? "flojos" : undefined,
        topic_id: focus && focus !== "flojos" ? focus : undefined,
        difficulty: difficulty || level?.difficulty,
        like_exam: copying || undefined,
      }}
      options={({ busy }) => (
        <div className="flex flex-col gap-3">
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
                <option value="">{canCopy ? "La del examen" : level ? `Automática: ${DIFFICULTY_NAMES[level.difficulty]}` : "Automática"}</option>
                <option value="basico">Fácil</option>
                <option value="intermedio">Media</option>
                <option value="avanzado">Difícil</option>
              </select>
            </label>
          </div>
          {level && !difficulty && (
            <p className={`text-sm ${muted}`}>
              Te conviene {DIFFICULTY_NAMES[level.difficulty]}: aciertas {Math.round(level.accuracy * 100)}% en tus últimas {level.answers} respuestas.
            </p>
          )}
          {canCopy && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={likeExam} disabled={busy} onChange={(e) => setLikeExam(e.target.checked)} />
              Tantas preguntas como el examen pasado
            </label>
          )}
        </div>
      )}
      note={(count) => (
        <p className={`text-sm ${muted}`}>
          {copying ? "Tantas preguntas como tu examen pasado. Usa hasta 7 consultas a la IA, según lo largo que sea el examen." : `${count} preguntas de ${topicName}. Usa ${callsFor(count) === 1 ? "1 consulta" : `${callsFor(count)} consultas`} a la IA${canCopy ? ", y una más la primera vez que lee el examen" : ""}.`}
        </p>
      )}
      onDone={onDone}
    />
  );
}
