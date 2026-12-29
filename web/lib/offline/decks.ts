import { newToday } from "@/lib/study/pace";
import { schedule } from "@/lib/study/scheduler";
import { dayKey } from "@/lib/study/today";
import type { Grade } from "@/lib/study/types";
import { pending } from "./outbox";
import { deviceStore, everyStore, type Store } from "./store";

/** Tarjeta guardada para repasar sin conexión (función offline_cards de la base). */
export type OfflineCard = {
  id: string;
  front: string;
  back: string;
  topic: string | null;
  file: string | null;
  page: number | null;
  due_at: string;
  interval_days: number;
  ease: number;
  reps: number;
  /** Nunca vista. */
  fresh: boolean;
};
/** Meta diaria de la cuenta y cuántas tarjetas distintas lleva repasadas ese día, en todos los cursos. */
export type Pace = { daily: number; day: string; done: number };
export type OfflineDeck = { id: string; name: string; cards: OfflineCard[] };
/** Un mazo con lo que ya toca; today: cuántas de ellas caben hoy (repasos y nuevas hasta la meta), como en la portada. */
export type DueDeck = OfflineDeck & { today: number };
type StoredDeck = OfflineDeck & { userId: string; savedAt: number };
/** De quién es el dispositivo. Un solo registro: activar el guardado con otra cuenta lo reemplaza. */
export type Device = { id: "dispositivo"; userId: string; on: boolean; savedAt: number | null; /** Sube al borrar o responder: una descarga empezada antes no se guarda. */ rev: number; pace?: Pace };

const get = async (s?: Store) => s ?? (await deviceStore());

export async function device(store?: Store): Promise<Device | null> {
  return (await (await get(store)).all<Device>("ajustes"))[0] ?? null;
}

/** Borra las tarjetas del dispositivo. Las respuestas por enviar se quedan: no tienen contenido. */
export async function wipeDecks(store?: Store): Promise<void> {
  for (const s of store ? [store] : await everyStore()) {
    await s.update<Device>("ajustes", "dispositivo", (d) => (d ? { ...d, savedAt: null, rev: d.rev + 1 } : null));
    await s.clear("mazos");
  }
}

export async function turnOff(store?: Store): Promise<void> {
  for (const s of store ? [store] : await everyStore()) {
    await s.clear("ajustes");
    await s.clear("mazos");
  }
}

export type DownloadResult = "ok" | "sin-red" | "sesion" | "otra-cuenta" | "pendientes" | "cambio";

/** Pregunta si la sesión sigue siendo de la cuenta guardada; si no, borra sus tarjetas. */
export async function verify(userId: string, store?: Store, load: typeof fetch = fetch): Promise<boolean> {
  const res = await load(`/api/offline?check=1&user_id=${userId}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (res?.status !== 401 && res?.status !== 409) return true;
  await wipeDecks(store);
  return false;
}

/**
 * Baja las tarjetas de los próximos días. Si la sesión terminó o es de otra cuenta, borra lo que hubiera.
 * Con respuestas sin enviar no reemplaza nada: volverían a salir tarjetas ya respondidas.
 */
export async function download(userId: string, store?: Store, load: typeof fetch = fetch): Promise<DownloadResult> {
  const s = await get(store);
  if ((await pending(userId, s)).length > 0) return "pendientes";
  const rev = (await device(s))?.rev;
  let res: Response;
  try {
    res = await load(`/api/offline?user_id=${userId}`, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  } catch {
    return "sin-red";
  }
  if (res.status === 401 || res.status === 409) {
    await wipeDecks(store);
    return res.status === 401 ? "sesion" : "otra-cuenta";
  }
  const body = res.ok ? ((await res.json().catch(() => null)) as { decks?: OfflineDeck[]; pace?: Pace } | null) : null;
  if (!body?.decks) return "sin-red";
  // Si mientras bajaba se cerró sesión, se apagó o se respondió algo, esta copia ya es vieja.
  const now = await device(s);
  if (!now?.on || now.userId !== userId || now.rev !== rev) return "cambio";
  const savedAt = Date.now();
  const keep = new Set(body.decks.map((d) => d.id));
  await s.remove("mazos", (await s.all<StoredDeck>("mazos")).filter((d) => !keep.has(d.id)).map((d) => d.id));
  for (const d of body.decks) await s.update<StoredDeck>("mazos", d.id, () => ({ ...d, userId, savedAt }));
  await s.update<Device>("ajustes", "dispositivo", (d) => (d ? { ...d, savedAt, pace: body.pace } : null));
  return "ok";
}

export async function turnOn(userId: string, store?: Store, load: typeof fetch = fetch): Promise<DownloadResult> {
  const s = await get(store);
  const before = await device(s);
  if (before && before.userId !== userId) await s.clear("mazos");
  await s.update<Device>("ajustes", "dispositivo", (d) => ({ id: "dispositivo", userId, on: true, savedAt: d?.userId === userId ? d.savedAt : null, rev: (d?.rev ?? 0) + 1 }));
  return download(userId, s, load);
}

/** Mazos con lo que toca repasar ahora, lo más atrasado primero y las nuevas al final. */
export async function dueDecks(store?: Store, now = Date.now()): Promise<{ userId: string; daily: number | null; decks: DueDeck[] } | null> {
  const s = await get(store);
  const d = await device(s);
  if (!d?.on) return null;
  const decks = (await s.all<StoredDeck>("mazos")).filter((m) => m.userId === d.userId);
  // Otro día sin conexión empieza la cuenta de nuevo.
  const done = d.pace && d.pace.day === dayKey(new Date(now)) ? d.pace.done : 0;
  return {
    userId: d.userId,
    daily: d.pace?.daily ?? null,
    decks: decks
      .map(({ id, name, cards }) => ({ id, name, cards: cards.filter((c) => Date.parse(c.due_at) <= now).sort((a, b) => Number(a.fresh) - Number(b.fresh) || a.due_at.localeCompare(b.due_at)) }))
      .map((m) => {
        const fresh = m.cards.filter((c) => c.fresh).length;
        const reviews = m.cards.length - fresh;
        return { ...m, today: d.pace ? reviews + newToday({ daily: d.pace.daily, done, reviews, fresh }) : m.cards.length };
      })
      .sort((a, b) => b.today - a.today || b.cards.length - a.cards.length || a.name.localeCompare(b.name, "es")),
  };
}

/**
 * Tras responder, la tarjeta deja de tocar hoy también en la copia del dispositivo. La fecha es una
 * estimación: la definitiva la pone el servidor al sincronizar y llega con la siguiente descarga.
 */
export async function markAnswered(courseId: string, cardId: string, grade: Grade, store?: Store, now = Date.now()): Promise<void> {
  const s = await get(store);
  const day = dayKey(new Date(now));
  await s.update<Device>("ajustes", "dispositivo", (d) => (d ? { ...d, rev: d.rev + 1, pace: d.pace && { ...d.pace, day, done: (d.pace.day === day ? d.pace.done : 0) + 1 } } : null));
  await s.update<StoredDeck>("mazos", courseId, (deck) => {
    if (!deck?.cards.some((c) => c.id === cardId)) return null;
    return {
      ...deck,
      cards: deck.cards.map((c) => {
        if (c.id !== cardId) return c;
        const next = schedule({ intervalDays: c.interval_days, ease: c.ease, reps: c.reps }, grade);
        return { ...c, fresh: false, interval_days: next.intervalDays, ease: next.ease, reps: next.reps, due_at: new Date(now + next.intervalDays * 86_400_000).toISOString() };
      }),
    };
  });
}

export async function deckSummary(store?: Store): Promise<{ cards: number }> {
  const decks = await (await get(store)).all<StoredDeck>("mazos");
  return { cards: decks.reduce((n, d) => n + d.cards.length, 0) };
}
