import { continueInMemory, deviceStore, type Store } from "./store";

/** Una calificación hecha en este dispositivo y todavía sin confirmar por el servidor. */
export type Answer = { id: string; userId: string; cardId: string; courseId: string; grade: 1 | 2 | 3 | 4; /** Hora del dispositivo, en ms. */ at: number };
export type Saved = { id: string; cardId: string; status: "guardada" | "descartada"; interval_days?: number; reason?: string };
/** sin-red: no hubo respuesta. sesion: hay que entrar de nuevo. otra-cuenta: la sesión es de otra persona. */
export type Stop = "sin-red" | "sesion" | "otra-cuenta" | "servidor";
export type FlushResult = { saved: Saved[]; left: number; stop: Stop | null };

const BATCH = 40;

export async function enqueue(a: Omit<Answer, "id" | "at">, store?: Store): Promise<Answer> {
  const answer: Answer = { ...a, id: newId(), at: Date.now() };
  const save = async (s: Store) => {
    // Reloj atrasado: nada se responde antes de la última descarga. Sin esto, al corregirse la hora la
    // respuesta parecería de hace meses y no movería el calendario.
    const [d] = await s.all<{ savedAt: number | null }>("ajustes");
    answer.at = Math.max(answer.at, d?.savedAt ?? 0);
    await s.update<Answer>("respuestas", answer.id, () => answer);
  };
  if (store) await save(store);
  else {
    const attempt = async () => save(await deviceStore());
    await attempt()
      .catch(attempt) // la base se había cerrado: se reabre una vez
      .catch(() => save(continueInMemory()));
  }
  return answer;
}

export async function pending(userId?: string, store?: Store): Promise<Answer[]> {
  const all = await (store ?? (await deviceStore())).all<Answer>("respuestas");
  return all.filter((a) => !userId || a.userId === userId).sort((a, b) => a.at - b.at);
}

/**
 * Envía lo pendiente de una cuenta, de lo más antiguo a lo más nuevo. Una respuesta sale de la cola solo
 * cuando el servidor contesta por ella; si se corta a mitad de camino se reenvía con el mismo identificador
 * y el servidor no la duplica. Nunca manda lo de una cuenta con la sesión de otra: el servidor compara.
 */
export async function flush(userId: string, store?: Store, send: typeof fetch = fetch): Promise<FlushResult> {
  const s = store ?? (await deviceStore());
  const run = async (): Promise<FlushResult> => {
    const saved: Saved[] = [];
    for (;;) {
      const queue = await pending(userId, s);
      if (queue.length === 0) return { saved, left: 0, stop: null };
      const batch = queue.slice(0, BATCH);
      const stop = (reason: Stop): FlushResult => ({ saved, left: queue.length, stop: reason });
      let res: Response;
      try {
        const now = Date.now();
        res = await send("/api/reviews/sync", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            user_id: userId,
            reviews: batch.map((a) => ({ id: a.id, card_id: a.cardId, grade: a.grade, age_s: Math.max(0, (now - a.at) / 1000) })),
          }),
          signal: AbortSignal.timeout(20_000),
        });
      } catch {
        return stop("sin-red");
      }
      if (res.status === 401) return stop("sesion");
      if (res.status === 409) return stop("otra-cuenta");
      const body = res.ok ? ((await res.json().catch(() => null)) as { results?: Omit<Saved, "cardId">[] } | null) : null;
      const byId = new Map(batch.map((a) => [a.id, a.cardId]));
      const answered = (body?.results ?? []).filter((r) => byId.has(r.id)).map((r) => ({ ...r, cardId: byId.get(r.id)! }));
      // Sin avance no se insiste: evita un bucle si el servidor contesta algo inesperado.
      if (answered.length === 0) return stop("servidor");
      await s.remove("respuestas", answered.map((r) => r.id));
      saved.push(...answered);
    }
  };
  // Un envío a la vez entre pestañas. Sin Web Locks solo se repetiría trabajo: el servidor no duplica.
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  return locks ? locks.request("estudiora-respuestas", run) : run();
}

/** randomUUID solo existe en contextos seguros (https o localhost). */
function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
