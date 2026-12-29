"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { btnSecondary, field } from "@/components/styles";
import type { TechniqueTopic } from "@/lib/study/technique-material";

/** Cambia el tema de la técnica (?tema=). Con botón, porque cambiar reinicia la sesión en curso. */
export function TopicPicker({ topics, value }: { topics: TechniqueTopic[]; value: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const [picked, setPicked] = useState(value ?? "");
  if (topics.length < 2) return null;
  return (
    <form
      className="flex max-w-full flex-wrap items-center gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(picked ? `${pathname}?tema=${picked}` : pathname);
      }}
    >
      <label className="flex min-w-0 max-w-full items-center gap-3">
        Tema
        <select value={picked} onChange={(e) => setPicked(e.target.value)} className={`${field} w-auto min-w-0 max-w-full`}>
          <option value="">Todos los temas</option>
          {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      {picked !== (value ?? "") && <button type="submit" className={btnSecondary}>Cambiar de tema</button>}
    </form>
  );
}
