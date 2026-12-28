"use client";

import { RichText } from "@/components/practice/rich-text";
import { btnSecondary, muted } from "@/components/study-ui";
import type { ApiItem, SelfScore } from "@/lib/generation/client";

export const letter = (i: number) => String.fromCharCode(65 + i);

const DIFFICULTY = ["", "Fácil", "Media", "Difícil"];

/** Tema y dificultad de una pregunta, si se conocen. */
export function ItemTags({ topic, difficulty }: { topic?: string | null; difficulty: number | null }) {
  const tags = [topic, difficulty ? DIFFICULTY[difficulty] : null].filter(Boolean);
  if (tags.length === 0) return null;
  return <p className={`text-sm ${muted}`}>{tags.join(", ")}</p>;
}

/** Opciones ya corregidas: cuál era, cuál se eligió y por qué cada una es o no la respuesta. */
export function ReviewedOptions({ item, chosen }: { item: ApiItem; chosen: string | null }) {
  return (
    <ul className="flex flex-col gap-2">
      {item.options.map((o, i) => {
        const right = o === item.back;
        const mine = o === chosen;
        const tone = right
          ? "border-blue-600 bg-blue-100 dark:border-blue-400 dark:bg-blue-900"
          : mine
            ? "border-rose-600 bg-rose-100 dark:border-rose-400 dark:bg-rose-950"
            : "border-zinc-200 dark:border-zinc-700";
        return (
          <li key={i} className={`flex gap-3 rounded-[0.625rem] border px-4 py-3 font-serif text-[1.05rem] ${tone}`}>
            <span className="font-sans font-bold">{letter(i)}</span>
            <div className="min-w-0 flex-1">
              <RichText text={o} />
              {(right || mine) && <span className="ml-2 font-sans text-sm font-bold">{right ? (mine ? "✓ Tu respuesta, correcta" : "✓ Correcta") : "✗ Tu respuesta"}</span>}
              {item.option_notes[i] && <p className="mt-1 text-base text-zinc-700 dark:text-zinc-200"><RichText text={item.option_notes[i]} /></p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function SolutionSteps({ steps }: { steps: string[] }) {
  if (steps.length === 0) return null;
  return (
    <ol className="flex list-decimal flex-col gap-1.5 pl-6 font-serif text-[1.05rem]">
      {steps.map((s, i) => <li key={i}><RichText text={s} /></li>)}
    </ol>
  );
}

const GRADES: { value: SelfScore; label: string }[] = [
  { value: 0, label: "No me salió" },
  { value: 0.5, label: "A medias" },
  { value: 1, label: "Me salió" },
];

/** La persona compara su respuesta con la modelo y dice cómo le fue. */
export function SelfGrade({ value, busy, onGrade, about }: { value: SelfScore | null; busy: boolean; onGrade: (s: SelfScore) => void; about: string }) {
  return (
    <div role="group" aria-label={`Cómo te fue en ${about}`} className="flex flex-wrap items-center gap-2">
      <span className="font-semibold">¿Cómo te fue?</span>
      {GRADES.map((g) => (
        <button
          key={g.value}
          type="button"
          disabled={busy}
          aria-pressed={value === g.value}
          onClick={() => onGrade(g.value)}
          className={`${btnSecondary} text-sm aria-pressed:border-blue-600 aria-pressed:bg-blue-100 dark:aria-pressed:border-blue-400 dark:aria-pressed:bg-blue-900`}
        >
          {g.label}
        </button>
      ))}
    </div>
  );
}
