"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { slug: "material", label: "Material" },
  { slug: "plan", label: "Plan" },
  { slug: "flashcards", label: "Flashcards" },
  { slug: "progreso", label: "Progreso" },
  { slug: "simulacro", label: "Simulacros" },
  { slug: "ejercicios", label: "Ejercicios" },
];

export function CourseTabs({ cursoId }: { cursoId: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Secciones del curso" className="border-b border-zinc-300 dark:border-zinc-700">
      <ul className="flex flex-wrap gap-1">
        {TABS.map((t) => {
          const href = `/estudio/${cursoId}/${t.slug}`;
          const current = pathname === href || (t.slug === "material" && pathname.startsWith(`/estudio/${cursoId}/archivos/`));
          return (
            <li key={t.slug}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={`inline-block border-b-2 px-3 py-2 font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${current ? "border-blue-700 text-blue-800 dark:border-blue-400 dark:text-blue-300" : "border-transparent text-zinc-700 hover:text-zinc-950 dark:text-zinc-300"}`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
