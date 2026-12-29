import { flush, type FlushResult } from "./outbox";

type Listener = (r: FlushResult, userId: string) => void;
const listeners = new Set<Listener>();

/** Avisa de cada envío, lo haya pedido el repaso o el agente de fondo. Devuelve cómo dejar de escuchar. */
export function onSync(l: Listener): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}

export async function sync(userId: string): Promise<FlushResult> {
  const r = await flush(userId);
  listeners.forEach((l) => l(r, userId));
  return r;
}
