"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const LINKS = [
  { href: "/estudio", label: "Mis cursos" },
  { href: "/cuenta", label: "Mi cuenta" },
];

function Links({ pathname }: { pathname: string }) {
  return LINKS.map((l) => (
    <Link
      key={l.href}
      href={l.href}
      aria-current={pathname === l.href ? "page" : undefined}
      className="rounded-lg px-2.5 py-2.5 text-[0.95rem] font-medium text-zinc-600 hover:text-foreground focus-visible:outline-2 focus-visible:outline-blue-500 aria-[current=page]:font-bold aria-[current=page]:text-foreground sm:px-3 dark:text-zinc-300"
    >
      {l.label}
    </Link>
  ));
}

function Current() {
  return <Links pathname={usePathname()} />;
}

/** Navegación principal con la sección actual marcada. */
export function NavLinks() {
  return (
    <Suspense fallback={<Links pathname="" />}>
      <Current />
    </Suspense>
  );
}
