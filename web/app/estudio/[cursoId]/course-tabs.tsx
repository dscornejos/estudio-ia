"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { Icon, type IconName } from "@/components/icons";

type Group = "material" | "practica" | "avance";

/** Secciones del curso, en el orden del menú. bar: va directo en la barra del celular; las demás, en «Más». */
const TABS: { slug: string; group: Group; label: string; icon: IconName; bar?: true }[] = [
  { slug: "material", group: "material", label: "Material", icon: "material" },
  { slug: "plan", group: "material", label: "Plan", icon: "plan" },
  { slug: "flashcards", group: "practica", label: "Flashcards", icon: "flashcards", bar: true },
  { slug: "ejercicios", group: "practica", label: "Ejercicios", icon: "ejercicios", bar: true },
  { slug: "tecnicas", group: "practica", label: "Técnicas", icon: "tecnicas" },
  { slug: "simulacro", group: "practica", label: "Simulacros", icon: "simulacro", bar: true },
  { slug: "tutor", group: "practica", label: "Tutor", icon: "tutor", bar: true },
  { slug: "progreso", group: "avance", label: "Progreso", icon: "progreso" },
];

/** Pantallas que viven dentro de una sección (components/study/section-title.tsx) y no salen en el menú. */
const INSIDE: Record<string, string> = { subrayados: "material", archivos: "material", perfil: "progreso" };

/** Separa los grupos del menú con una línea, sin rótulos. */
const split = "border-t border-zinc-300/70 mt-2 pt-2 dark:border-zinc-700";

// La letra de la barra no crece sin tope: con la letra grande, los cinco rótulos se pisaban.
const barItem = "flex w-full min-w-0 flex-col items-center gap-0.5 rounded-lg px-0.5 pt-2 pb-1.5 text-[length:min(0.75rem,3.4vw)] leading-4 font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500";
const on = "text-blue-700 dark:text-blue-300";
const off = "text-zinc-600 dark:text-zinc-300";

/** Navegación del curso: menú al costado en pantallas anchas y barra fija abajo en el celular. */
export function CourseTabs({ cursoId, empty = false }: { cursoId: string; /** Curso sin material: subirlo va primero en la barra del celular. */ empty?: boolean }) {
  const pathname = usePathname();
  const more = useRef<HTMLDivElement>(null);
  const slug = pathname.split("/")[3] ?? "";
  const section = INSIDE[slug] ?? slug;
  const tabs = TABS.map((t) => {
    const href = `/estudio/${cursoId}/${t.slug}`;
    const bar = empty ? t.slug === "material" || (t.bar && t.slug !== "simulacro") : t.bar;
    return { ...t, bar, href, current: section === t.slug };
  });
  const rest = tabs.filter((t) => !t.bar);
  return (
    <>
      <nav aria-label="Secciones del curso" className="hidden lg:block">
        <ul className="flex flex-col gap-0.5">
          {tabs.map((t, i) => (
            <li key={t.slug} className={i > 0 && t.group !== tabs[i - 1].group ? split : undefined}>
              <Link
                href={t.href}
                aria-current={t.current ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-[0.625rem] px-3 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-blue-500 ${t.current ? "bg-blue-700 font-bold text-white dark:bg-blue-400 dark:text-zinc-950" : "hover:bg-zinc-200/70 dark:hover:bg-zinc-800"}`}
              >
                <Icon name={t.icon} size={20} />
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <nav aria-label="Secciones del curso" className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-300 bg-surface pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] lg:hidden dark:border-zinc-700">
        <ul className="mx-auto grid max-w-lg grid-cols-5 px-1">
          {tabs.filter((t) => t.bar).map((t) => (
            <li key={t.slug}>
              <Link href={t.href} aria-current={t.current ? "page" : undefined} className={`${barItem} ${t.current ? on : off}`}>
                <Icon name={t.icon} size={24} />
                <span className="max-w-full truncate">{t.label}</span>
              </Link>
            </li>
          ))}
          <li>
            <button type="button" popoverTarget="mas-secciones" className={`${barItem} ${rest.some((t) => t.current) ? on : off}`}>
              <Icon name="mas" size={24} />
              Más
            </button>
          </li>
        </ul>
        <div ref={more} id="mas-secciones" popover="auto" className="inset-auto right-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] m-0 w-56 rounded-xl border border-zinc-300 bg-surface p-1.5 text-foreground shadow-[0_12px_32px_rgb(10_31_45/0.28)] dark:border-zinc-600">
          <ul>
            {rest.map((t, i) => (
              <li key={t.slug} className={i > 0 && t.group !== rest[i - 1].group ? split : undefined}>
                <Link
                  href={t.href}
                  aria-current={t.current ? "page" : undefined}
                  onClick={() => more.current?.hidePopover()}
                  className={`flex min-h-12 items-center gap-3 rounded-lg px-3 font-semibold focus-visible:outline-2 focus-visible:outline-blue-500 ${t.current ? on : ""}`}
                >
                  <Icon name={t.icon} />
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </nav>
    </>
  );
}
