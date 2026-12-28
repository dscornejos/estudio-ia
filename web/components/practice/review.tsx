"use client";

import { RichText } from "@/components/practice/rich-text";
import { btnSecondary } from "@/components/study-ui";
import type { ApiItem, SelfScore } from "@/lib/generation/client";

export const letter = (i: number) => String.fromCharCode(65 + i);

const DIFFICULTY = ["", "Fácil", "Media", "Difícil"];

/** Tema y dificultad de una pregunta, si se conocen. */
export function ItemTags({ topic, difficulty }: { topic?: string | null; difficulty: number | null }) {
  const tags = [topic, difficulty ? DIFFICULTY[difficulty] : null].filter(Boolean);
  if (tags.length === 0) return null;
  return <p className="text-sm text-zinc-600 dark:text-zinc-400">{tags.join(" · ")}</p>;
}

/** Opciones ya corregidas: cuál era, cuál se eligió y por qué cada una es o no la respuesta. */
export function ReviewedOptions({ item, chosen }: { item: ApiItem; chosen: string | null }) {
  return (
    <ul className="flex flex-col gap-2">
      {item.options.map((o, i) => {
        const right = o === item.back;
        const mine = o === chosen;
        const tone = right
          ? "border-teal-600 bg-teal-50 dark:bg-teal-950/40"
          : mine
            ? "border-rose-500 bg-rose-50 dark:bg-rose-950/40"
            : "border-zinc-300 dark:border-zinc-700";
        return (
          <li key={i} className={`flex gap-3 rounded-lg border p-3 ${tone}`}>
            <span className="font-medium">{letter(i)}</span>
            <div className="min-w-0 flex-1">
              <RichText text={o} />
              {(right || mine) && <span className="ml-2 text-sm font-medium">{right ? (mine ? "✓ Tu respuesta, correcta" : "✓ Correcta") : "✗ Tu respuesta"}</span>}
              {item.option_notes[i] && <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300"><RichText text={item.option_notes[i]} /></p>}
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
    <ol className="flex list-decimal flex-col gap-1 pl-6">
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
      <span className="text-sm">¿Cómo te fue?</span>
      {GRADES.map((g) => (
        <button
          key={g.value}
          type="button"
          disabled={busy}
          aria-pressed={value === g.value}
          onClick={() => onGrade(g.value)}
          className={`${btnSecondary} text-sm aria-pressed:border-blue-700 aria-pressed:bg-blue-50 dark:aria-pressed:border-blue-400 dark:aria-pressed:bg-zinc-800`}
        >
          {g.label}
        </button>
      ))}
    </div>
  );
}
