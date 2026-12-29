import { Icon } from "@/components/icons";
import { card, muted } from "@/components/study-ui";

/** Guía de arranque: se muestra hasta el primer repaso. */
export function FirstSteps({ done }: { done: { course: boolean; material: boolean; cards: boolean; review: boolean } }) {
  const steps = [
    { ok: done.course, title: "Crea un curso", text: "Uno por materia: Farmacología, Cálculo…" },
    { ok: done.material, title: "Sube tu material", text: "PDF, Word, diapositivas o fotos: apuntes, libros, sílabo o exámenes pasados." },
    { ok: done.cards, title: "Genera tus flashcards", text: "Cada una cita la página de donde sale." },
    { ok: done.review, title: "Haz tu primer repaso", text: "Unos minutos bastan. Mañana vuelve lo que más te costó." },
  ];
  const current = steps.findIndex((s) => !s.ok);
  return (
    <section aria-labelledby="primeros" className={`${card} p-5 sm:p-7`}>
      <h2 id="primeros" className="text-xl font-bold">Tus primeros pasos</h2>
      <ol className="mt-5 flex flex-col gap-4">
        {steps.map((s, i) => (
          <li key={s.title} aria-current={i === current ? "step" : undefined} className="flex gap-3">
            <span aria-hidden="true" className={`flex size-8 shrink-0 items-center justify-center rounded-full font-bold ${s.ok ? "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100" : i === current ? "bg-blue-700 text-white dark:bg-blue-400 dark:text-zinc-950" : "border border-zinc-400 text-zinc-600 dark:border-zinc-500 dark:text-zinc-300"}`}>
              {s.ok ? <Icon name="ok" size={18} /> : i + 1}
            </span>
            <div className="pt-0.5">
              <p className={s.ok || i !== current ? muted : "text-lg font-bold"}>
                {s.title}
                {s.ok && <span className="sr-only"> (hecho)</span>}
              </p>
              {i === current && <p className={muted}>{s.text}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
