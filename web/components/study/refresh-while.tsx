"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Vuelve a pedir la página cada pocos segundos mientras esté montado y la pestaña a la vista. */
export function RefreshWhile({ every = 5000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, every);
    return () => clearInterval(id);
  }, [router, every]);
  return null;
}
