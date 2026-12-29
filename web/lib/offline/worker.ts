/** El trabajador solo corre en la app publicada: en desarrollo serviría código viejo. */
export const canStudyOffline = () => process.env.NODE_ENV === "production" && typeof navigator !== "undefined" && "serviceWorker" in navigator && typeof caches !== "undefined";

/** Instala o actualiza el trabajador y espera a que la página sin conexión esté guardada. */
export async function installWorker(): Promise<void> {
  await navigator.serviceWorker.register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD}`, { updateViaCache: "none" });
  await navigator.serviceWorker.ready;
}

export async function removeWorker(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  await reg?.unregister();
  for (const key of await caches.keys()) if (key.startsWith("estudiora-")) await caches.delete(key);
}
