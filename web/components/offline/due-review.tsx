"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ComponentProps } from "react";
import { ReviewSession } from "@/app/estudio/[cursoId]/flashcards/review-session";
import { EmptyState, ListSkeleton } from "@/components/study-ui";
import { pending } from "@/lib/offline/outbox";
import { sentCards, sync } from "@/lib/offline/sync";

const NONE: ReadonlySet<string> = new Set();

/**
 * Repaso del día sin las tarjetas que ya se respondieron en este dispositivo, estén por enviar o recién
 * enviadas por el agente de fondo: responderlas otra vez crearía un segundo repaso. Se mira una vez, al abrir.
 */
export function DueReview(props: ComponentProps<typeof ReviewSession>) {
  const { userId, cards } = props;
  const router = useRouter();
  const [answered, setAnswered] = useState(NONE);
  const [busy, setBusy] = useState(false);
  // Hasta que llegue la lista nueva no se muestra la anterior.
  const [refreshing, refresh] = useTransition();
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    void (async () => {
      const waiting = (await pending(userId)).map((a) => a.cardId);
      const known = new Set([...sentCards(), ...waiting]);
      if (!cards.some((c) => known.has(c.id))) return;
      setBusy(true);
      if (waiting.length > 0) await sync(userId);
      setAnswered(known);
      refresh(() => router.refresh());
    })()
      .catch(() => {})
      .finally(() => setBusy(false));
  }, [userId, cards, router]);

  if (busy || refreshing) return <ListSkeleton label="Preparando tu repaso…" />;
  const left = cards.filter((c) => !answered.has(c.id));
  if (left.length === 0) return <EmptyState title="Ya respondiste estas tarjetas">Tus respuestas están guardadas en este dispositivo y se enviarán solas en cuanto se pueda.</EmptyState>;
  return <ReviewSession {...props} key={left.map((c) => c.id).join()} cards={left} total={props.total - (cards.length - left.length)} />;
}
