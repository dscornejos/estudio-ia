"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ReviewSession } from "@/app/estudio/[cursoId]/flashcards/review-session";
import { OfflineAgent } from "@/components/offline/agent";
import { btnPrimary, btnSecondary, card, EmptyState, ListSkeleton, muted } from "@/components/study-ui";
import { dueDecks, type OfflineDeck } from "@/lib/offline/decks";
import { pending } from "@/lib/offline/outbox";
import { onSync } from "@/lib/offline/sync";

type Data = { userId: string; decks: OfflineDeck[] } | null;
/** Tarjetas por sesión sin conexión: no se conoce la preferencia de la cuenta. */
const SESSION = 30;

/** Repasos y nuevas por separado: las nuevas pueden esperar. */
function amount(d: OfflineDeck): string {
  const fresh = d.cards.filter((c) => c.fresh).length;
  const due = d.cards.length - fresh;
  return [due > 0 && `${due} por repasar`, fresh > 0 && `${fresh} ${fresh === 1 ? "nueva" : "nuevas"}`].filter(Boolean).join(" y ");
}

/** La página que se quería abrir, si es de la propia app. */
function target(): string {
  try {
    const url = new URL(new URLSearchParams(window.location.search).get("de") ?? "/estudio", window.location.origin);
    return url.origin === window.location.origin && url.pathname !== "/sin-conexion" ? url.pathname + url.search : "/estudio";
  } catch {
    return "/estudio";
  }
}

export function OfflineHome() {
  const [data, setData] = useState<Data | undefined>(undefined);
  const [left, setLeft] = useState(0);
  const [online, setOnline] = useState(false);
  const [deck, setDeck] = useState<OfflineDeck | null>(null);

  const title = useRef<HTMLHeadingElement>(null);
  const back = useRef(false);

  const load = useCallback(async () => {
    const [d, p] = await Promise.all([dueDecks(), pending()]);
    setData(d);
    setLeft(p.length);
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void load().catch(() => setData(null)));
    const stop = onSync((r) => {
      void pending().then((p) => setLeft(p.length), () => {});
      if (!r.stop) setOnline(true);
    });
    const change = () => setOnline(navigator.onLine);
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    return () => {
      clearTimeout(first);
      stop();
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
    };
  }, [load]);

  // Al salir del repaso el botón pulsado desaparece: el foco pasa al título.
  useEffect(() => {
    if (deck) back.current = true;
    else if (back.current) title.current?.focus();
  }, [deck]);

  if (deck && data) {
    const now = deck.cards.slice(0, SESSION);
    return (
      <section aria-labelledby="t" className="flex flex-col gap-4 sm:gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 id="t" className="text-2xl font-bold">{deck.name}</h1>
          <button type="button" className={btnSecondary} onClick={() => { setDeck(null); void load(); }}>Salir</button>
        </div>
        <ReviewSession
          key={now.map((c) => c.id).join()}
          offline
          userId={data.userId}
          courseId={deck.id}
          total={deck.cards.length}
          freshLeft={deck.cards.slice(SESSION).filter((c) => c.fresh).length}
          cards={now.map((c) => ({ id: c.id, front: c.front, back: c.back, topic: c.topic, source: c.file ? { fileName: c.file, page: c.page ?? 0 } : null }))}
          onExit={() => { setDeck(null); void load(); }}
        />
        <OfflineAgent />
      </section>
    );
  }

  const some = !!data?.decks.some((d) => d.cards.length > 0);
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 ref={title} tabIndex={-1} className="text-3xl font-extrabold outline-none">{online ? "Ya hay conexión" : "Sin conexión"}</h1>
        {data !== undefined && (
          <p className={`max-w-prose ${muted}`}>
            {some
              ? "Puedes repasar las tarjetas guardadas en este dispositivo. Tus respuestas se enviarán solas cuando vuelva internet."
              : data
                ? "No te quedan tarjetas por repasar hoy en este dispositivo."
                : "Estudiora necesita internet para abrir esta página."}
          </p>
        )}
        {left > 0 && <p role="status" className="font-semibold">{left === 1 ? "1 respuesta guardada, por enviar." : `${left} respuestas guardadas, por enviar.`}</p>}
      </div>
      {data === undefined ? (
        <ListSkeleton label="Buscando tus tarjetas guardadas…" />
      ) : some ? (
        <ul className="flex flex-col gap-3">
          {data!.decks.filter((d) => d.cards.length > 0).map((d) => (
            <li key={d.id} className={`${card} flex flex-wrap items-center justify-between gap-3 p-5`}>
              <div className="min-w-0">
                <h2 className="font-serif text-xl font-semibold [overflow-wrap:anywhere]">{d.name}</h2>
                <p className={muted}>{amount(d)}</p>
              </div>
              <button type="button" className={btnPrimary} aria-label={`Repasar ${d.name}`} onClick={() => setDeck(d)}>Repasar</button>
            </li>
          ))}
        </ul>
      ) : !data && (
        <EmptyState title="Para la próxima, guarda tus tarjetas">Con conexión, entra a Flashcards y activa «Estudiar sin conexión en este dispositivo».</EmptyState>
      )}
      <button type="button" className={`${online ? btnPrimary : btnSecondary} self-start`} onClick={() => window.location.assign(target())}>
        {online ? "Volver a Estudiora" : "Probar la conexión"}
      </button>
      <OfflineAgent />
    </>
  );
}
