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
      className="rounded-md px-3 py-2 hover:bg-zinc-100 aria-[current=page]:font-semibold aria-[current=page]:text-blue-800 dark:hover:bg-zinc-800 dark:aria-[current=page]:text-blue-200"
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
