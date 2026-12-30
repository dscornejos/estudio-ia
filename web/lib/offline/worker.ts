/** El trabajador solo corre en la app publicada: en desarrollo serviría código viejo. */
export const canStudyOffline = () => process.env.NODE_ENV === "production" && typeof navigator !== "undefined" && "serviceWorker" in navigator && typeof caches !== "undefined";

/** Instala o actualiza el trabajador y espera a que la página sin conexión esté guardada. Falla si no se pudo. */
export async function installWorker(): Promise<void> {
  const reg = await navigator.serviceWorker.register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD}`, { updateViaCache: "none" });
  const next = reg.installing;
  if (!next) return;
  await new Promise<void>((resolve, reject) => {
    const limit = setTimeout(() => reject(new Error("instalación lenta")), 45_000);
    const check = () => {
      if (next.state === "activated") resolve();
      else if (next.state === "redundant") reject(new Error("instalación fallida"));
      else return;
      clearTimeout(limit);
    };
    next.addEventListener("statechange", check);
    check();
  });
}

export async function removeWorker(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  // Con recordatorios activados el trabajador se queda: sin él no llegan los avisos.
  if (!(await reg?.pushManager?.getSubscription().catch(() => null))) await reg?.unregister();
  for (const key of await caches.keys()) if (key.startsWith("estudiora-")) await caches.delete(key);
}
