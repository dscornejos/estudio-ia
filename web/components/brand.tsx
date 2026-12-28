import Link from "next/link";

/** Marca: un libro abierto del que sube una aurora. */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="#0c2a3d" />
      <g strokeLinecap="round" strokeWidth="2.4">
        <path d="M8 18.5V13M12 19V8.5M20 19V6.5M24 18.5V11" stroke="#45e0a0" />
        <path d="M16 20V10.5" stroke="#e0437e" />
      </g>
      <path d="M5.5 22.5c3.7-1.7 7.3-1.5 10.5.7 3.2-2.2 6.8-2.4 10.5-.7" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark({ href = "/estudio", size = "text-xl" }: { href?: string; size?: string }) {
  return (
    <Link href={href} className={`inline-flex items-center gap-2.5 rounded-md font-extrabold tracking-tight ${size} focus-visible:outline-2 focus-visible:outline-offset-4`}>
      <LogoMark />
      Estudiora
    </Link>
  );
}
