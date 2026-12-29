import Link from "next/link";

const PAIRS = {
  material: { label: "Material y subrayados", items: [["material", "Material"], ["subrayados", "Subrayados"]] },
  flashcards: { label: "Repaso y tarjetas", items: [["flashcards", "Repaso"], ["flashcards/mazo", "Mis tarjetas"]] },
  progreso: { label: "Progreso y perfil", items: [["progreso", "Progreso"], ["perfil", "Cómo aprendes"]] },
} as const;

type Pair = keyof typeof PAIRS;
type Slug<P extends Pair> = (typeof PAIRS)[P]["items"][number][0];

/**
 * Título de una sección que tiene dos pantallas: la actual es el encabezado y la otra, un enlace a su lado.
 * Así el menú del curso lleva una sola entrada por sección.
 */
export function SectionTitle<P extends Pair>({ courseId, pair, at, id = "t" }: { courseId: string; pair: P; at: Slug<P>; id?: string }) {
  const { items, label } = PAIRS[pair];
  return (
    <div role="group" aria-label={label} data-chrome className="flex flex-wrap items-baseline gap-x-5 text-[1.5rem] leading-tight font-bold tracking-[-0.015em] sm:gap-x-7 sm:text-2xl">
      {items.map(([slug, name]) =>
        slug === at ? (
          <h2 key={slug} id={id} className="border-b-3 border-blue-600 pb-1 dark:border-blue-400">{name}</h2>
        ) : (
          <Link key={slug} href={`/estudio/${courseId}/${slug}`} className="rounded-sm border-b-3 border-transparent pb-1 text-zinc-500 transition-colors hover:border-zinc-400 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:text-zinc-400">{name}</Link>
        ),
      )}
    </div>
  );
}
