/** Los avisos en este navegador. */
import { device } from "@/lib/offline/decks";
import { canStudyOffline, installWorker, removeWorker } from "@/lib/offline/worker";

/** Necesita la app publicada (service worker) y un navegador con avisos. En iPhone, solo instalada. */
export const canPush = () => canStudyOffline() && "PushManager" in window && "Notification" in window;

export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

const call = async (method: string, path: string, body: unknown) => {
  const res = await fetch(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { title?: string } | null)?.title ?? "No pudimos completar la acción");
};

const bytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/**
 * Pide permiso, suscribe este dispositivo y lo guarda. "denegado" si no hubo permiso.
 * Llamar directo desde el clic: Safari solo pregunta como respuesta a un toque.
 */
export async function enablePush(publicKey: string, hour: number): Promise<"ok" | "denegado"> {
  if ((await Notification.requestPermission()) !== "granted") return "denegado";
  await installWorker();
  const reg = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: bytes(publicKey) };
  // Una suscripción hecha con otras claves (base restaurada) no sirve: se reemplaza.
  const sub = await reg.pushManager.subscribe(options).catch(async () => {
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    return reg.pushManager.subscribe(options);
  });
  try {
    await call("POST", "/api/reminders", { subscription: sub.toJSON(), hour });
  } catch (e) {
    await sub.unsubscribe().catch(() => {});
    throw e;
  }
  return "ok";
}

/** Apaga los avisos aquí: en el navegador aunque el servidor no conteste. */
export async function disablePush(): Promise<void> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const sub = await currentSubscription();
  if (!sub) return;
  const { endpoint } = sub;
  await sub.unsubscribe();
  await call("DELETE", "/api/reminders", { endpoint }).catch(() => {});
  // El trabajador solo se queda si además se estudia sin conexión.
  if (!(await device().catch(() => null))?.on) await removeWorker().catch(() => {});
}

export const changeHour = (hour: number) => call("PATCH", "/api/reminders", { hour });
export const testPush = (endpoint: string) => call("POST", "/api/reminders/test", { endpoint });
