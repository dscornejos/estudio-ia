import Link from "next/link";

/** Marca: un libro abierto cuyas páginas se abren en arcos de aurora. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="estudiora-g" x1="2" y1="26" x2="30" y2="6" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2dd4bf" />
          <stop offset="0.55" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#f472b6" />
        </linearGradient>
      </defs>
      <path d="M3 24c4-3.2 9-3.2 13 0 4-3.2 9-3.2 13 0V9c-4-3.2-9-3.2-13 0-4-3.2-9-3.2-13 0v15Z" fill="url(#estudiora-g)" opacity="0.18" />
      <path d="M16 24V9M3 24V9c4-3.2 9-3.2 13 0 4-3.2 9-3.2 13 0v15c-4-3.2-9-3.2-13 0-4-3.2-9-3.2-13 0Z" stroke="url(#estudiora-g)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 5.5c3-1.6 5.5-1.6 8 0M16 5.5c2.5-1.6 5-1.6 8 0" stroke="url(#estudiora-g)" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}

export function Wordmark({ href = "/estudio", size = "text-xl" }: { href?: string; size?: string }) {
  return (
    <Link href={href} className={`inline-flex items-center gap-2 font-semibold tracking-tight ${size} focus-visible:outline-2 focus-visible:outline-offset-4`}>
      <LogoMark />
      <span className="text-aurora">Estudiora</span>
    </Link>
  );
}
