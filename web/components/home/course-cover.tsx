import Link from "next/link";
import type { CSSProperties } from "react";
import { coverColor } from "@/lib/study/covers";
import { domainLabel } from "@/lib/study/domains";

/** Un curso como cuaderno forrado: el color dice el tipo de materia y la etiqueta, el nombre. */
export function CourseCover({ name, domain, href }: { name: string; domain: string | null; href: string }) {
  return (
    <div style={{ "--tapa": coverColor(domain) } as CSSProperties} className="cuaderno flex aspect-[4/5] flex-col pt-[18%] pr-[7%] pl-[calc(7%+0.75rem)] transition-transform duration-200 group-hover:-translate-y-1 group-hover:-rotate-1">
      <div className="flex min-h-[46%] flex-col justify-between gap-2 rounded-[3px] bg-white px-2.5 py-2.5 sm:px-3 text-[#0f2533]">
        <h3 className="font-serif text-[0.95rem] leading-tight font-semibold text-wrap hyphens-auto [hyphenate-limit-chars:14_4_4] [overflow-wrap:break-word] sm:text-lg">
          <Link href={href} className="line-clamp-3 after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-blue-500">
            {name}
          </Link>
        </h3>
        {domain && <p className="line-clamp-2 border-t border-[#e0437e]/50 pt-1.5 text-xs leading-snug text-[#465b65]">{domainLabel(domain)}</p>}
      </div>
    </div>
  );
}
