import { card } from "@/components/study-ui";

/** Guía de arranque: se muestra hasta el primer repaso. */
export function FirstSteps({ done }: { done: { course: boolean; material: boolean; cards: boolean; review: boolean } }) {
  const steps = [
    { ok: done.course, title: "Crea un curso", text: "Uno por materia: Farmacología, Cálculo…" },
    { ok: done.material, title: "Sube tu material", text: "PDF, Word o diapositivas: apuntes, libros, sílabo o exámenes pasados." },
    { ok: done.cards, title: "Genera tus flashcards", text: "Cada una cita la página de donde sale." },
    { ok: done.review, title: "Haz tu primer repaso", text: "Unos minutos bastan. Mañana vuelve lo que más te costó." },
  ];
  const current = steps.findIndex((s) => !s.ok);
  return (
    <section aria-labelledby="primeros" className={`${card} p-5`}>
      <h2 id="primeros" className="font-semibold">Primeros pasos · {steps.filter((s) => s.ok).length} de {steps.length}</h2>
      <ol className="mt-3 flex flex-col gap-3">
        {steps.map((s, i) => (
          <li key={s.title} aria-current={i === current ? "step" : undefined} className="flex gap-3">
            <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm ${s.ok ? "bg-aurora font-bold text-zinc-950" : i === current ? "border-2 border-violet-500 font-semibold" : "border border-zinc-300 dark:border-zinc-700"}`}>
              {s.ok ? "✓" : i + 1}
            </span>
            <div>
              <p className={s.ok ? "text-zinc-600 line-through dark:text-zinc-400" : "font-medium"}>
                {s.title}
                {s.ok && <span className="sr-only"> (hecho)</span>}
              </p>
              {i === current && <p className="text-sm text-zinc-600 dark:text-zinc-400">{s.text}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
