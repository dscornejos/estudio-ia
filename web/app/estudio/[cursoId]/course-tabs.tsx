"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const TABS = [
  { slug: "material", label: "Material" },
  { slug: "plan", label: "Plan" },
  { slug: "flashcards", label: "Flashcards" },
  { slug: "tutor", label: "Tutor" },
  { slug: "progreso", label: "Progreso" },
  { slug: "simulacro", label: "Simulacros" },
  { slug: "ejercicios", label: "Ejercicios" },
];

export function CourseTabs({ cursoId }: { cursoId: string }) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  // En pantallas angostas la pestaña activa puede quedar fuera de la vista: se centra sin mover la página.
  useEffect(() => {
    const nav = navRef.current;
    const tab = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !tab) return;
    const offset = tab.getBoundingClientRect().left - nav.getBoundingClientRect().left;
    nav.scrollLeft += offset - (nav.clientWidth - tab.clientWidth) / 2;
  }, [pathname]);
  return (
    <nav ref={navRef} data-chrome aria-label="Secciones del curso" className="-mx-4 overflow-x-auto [scrollbar-width:none] border-b border-zinc-200 px-4 sm:mx-0 sm:px-0 dark:border-zinc-800">
      <ul className="flex min-w-max gap-1">
        {TABS.map((t) => {
          const href = `/estudio/${cursoId}/${t.slug}`;
          const current = pathname === href || (t.slug === "material" && pathname.startsWith(`/estudio/${cursoId}/archivos/`));
          return (
            <li key={t.slug}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={`inline-block whitespace-nowrap border-b-2 px-3 py-2.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-violet-500 ${current ? "border-violet-500 text-blue-800 dark:text-blue-200" : "border-transparent text-zinc-600 hover:border-zinc-300 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"}`}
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
