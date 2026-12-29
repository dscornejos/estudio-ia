"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { ListSkeleton } from "@/components/study-ui";
import { pending } from "@/lib/offline/outbox";
import { sync } from "@/lib/offline/sync";

/**
 * Si alguna de estas tarjetas ya se respondió en este dispositivo y falta enviarla, la envía y vuelve a
 * pedir la lista antes de empezar: si no, saldría otra vez.
 */
export function PendingGate({ userId, cardIds, children }: { userId: string; cardIds: string[]; children: ReactNode }) {
  const router = useRouter();
  const [waiting, setWaiting] = useState(false);
  // Hasta que llegue la lista nueva no se muestra la anterior.
  const [refreshing, refresh] = useTransition();
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    void (async () => {
      const ids = new Set(cardIds);
      if (!(await pending(userId)).some((a) => ids.has(a.cardId))) return;
      setWaiting(true);
      const r = await sync(userId);
      if (r.saved.length > 0) refresh(() => router.refresh());
    })()
      .catch(() => {})
      .finally(() => setWaiting(false));
  }, [userId, cardIds, router]);
  return waiting || refreshing ? <ListSkeleton label="Enviando tus respuestas guardadas…" /> : children;
}
