/*
 * Trabajador de Estudiora para estudiar sin conexión. Solo existe si la persona lo activó (components/offline).
 * Guarda el código de la app (/_next/static) y la página /sin-conexion, que son iguales para todos. Nunca
 * guarda páginas con datos, respuestas de la API ni archivos: las tarjetas viven en IndexedDB (lib/offline).
 * Se registra como /sw.js?v=<versión>: una versión nueva de la app instala otro y borra la caché anterior.
 */
const VERSION = new URL(self.location.href).searchParams.get("v") || "0";
const PREFIX = "estudiora-";
const CACHE = PREFIX + VERSION;
const PAGE = "/sin-conexion";

/** Guarda la página y todo lo que necesita: scripts, estilos y las fuentes que piden los estilos. */
async function precache() {
  const cache = await caches.open(CACHE);
  const page = await fetch(PAGE, { cache: "no-store", redirect: "error" });
  if (!page.ok) throw new Error("sin-conexion " + page.status);
  const html = await page.clone().text();
  const files = new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) || []);
  for (const css of [...files].filter((f) => f.split("?")[0].endsWith(".css"))) {
    const text = await (await fetch(css)).text();
    for (const [, url] of text.matchAll(/url\(\s*["']?([^"')]+\.woff2)["']?\s*\)/g)) files.add(new URL(url, new URL(css, self.location.origin)).pathname);
  }
  await cache.addAll([...files]);
  await cache.put(PAGE, page);
}

self.addEventListener("install", (event) => event.waitUntil(precache().then(() => self.skipWaiting())));

self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
      // La página se pide a la vez que arranca el trabajador: así no retrasa la navegación.
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  ),
);

async function fromCache(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.status === 200) void cache.put(request, res.clone()).catch(() => {});
  return res;
}

async function navigate(event, url) {
  try {
    return (await event.preloadResponse) || (await fetch(event.request));
  } catch (error) {
    if (url.pathname !== PAGE) return Response.redirect(PAGE + "?de=" + encodeURIComponent(url.pathname + url.search), 302);
    const page = await (await caches.open(CACHE)).match(PAGE);
    if (page) return page;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) event.respondWith(fromCache(request));
  // Descargas y enlaces de correo (/api, /auth) siguen su camino normal.
  else if (request.mode === "navigate" && !/^\/(api|auth)\//.test(url.pathname)) event.respondWith(navigate(event, url));
});
