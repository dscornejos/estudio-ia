"use client";

import { usePathname, useRouter } from "next/navigation";
import { field } from "@/components/styles";
import type { TechniqueTopic } from "@/lib/study/technique-material";

/** Cambia el tema de la técnica (?tema=). */
export function TopicPicker({ topics, value }: { topics: TechniqueTopic[]; value: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  if (topics.length < 2) return null;
  return (
    <label className="flex max-w-full items-center gap-3">
      Tema
      <select value={value ?? ""} onChange={(e) => router.push(e.target.value ? `${pathname}?tema=${e.target.value}` : pathname)} className={`${field} w-auto min-w-0 max-w-full`}>
        <option value="">Todos los temas</option>
        {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
    </label>
  );
}
