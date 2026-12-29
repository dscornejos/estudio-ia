import { flush, type FlushResult } from "./outbox";

type Listener = (r: FlushResult, userId: string) => void;
const listeners = new Set<Listener>();
const sent = new Set<string>();

const tell: Listener = (r, userId) => {
  r.saved.forEach((x) => sent.add(x.cardId));
  listeners.forEach((l) => l(r, userId));
};
// Las otras pestañas también se enteran: comparten la cola.
const channel = typeof window === "undefined" || typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("estudiora-envios");
if (channel) channel.onmessage = (e: MessageEvent<{ r: FlushResult; userId: string }>) => tell(e.data.r, e.data.userId);

/** Avisa de cada envío, lo haya pedido el repaso, el agente de fondo u otra pestaña. Devuelve cómo dejar de escuchar. */
export function onSync(l: Listener): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** Tarjetas cuya respuesta se envió desde que se abrió la página: ninguna vuelve a tocar el mismo día. */
export const sentCards = (): ReadonlySet<string> => sent;

export async function sync(userId: string): Promise<FlushResult> {
  const r = await flush(userId);
  tell(r, userId);
  channel?.postMessage({ r, userId });
  return r;
}
