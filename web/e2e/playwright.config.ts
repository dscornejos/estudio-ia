import { defineConfig, devices } from "@playwright/test";

/**
 * Con E2E_MOVIL=1 los mismos recorridos corren en tamaño de teléfono: iPhone (WebKit, el motor de Safari) y
 * Android (Chromium). Sin WebKit instalado, E2E_WEBKIT_WS apunta a un servidor de Playwright que lo tenga.
 */
const ws = process.env.E2E_WEBKIT_WS;
const phones = [
  { name: "iphone", use: { ...devices["iPhone 14"], launchOptions: {}, ...(ws ? { connectOptions: { wsEndpoint: ws } } : {}) } },
  { name: "android", use: { ...devices["Pixel 7"] } },
];

/** Se corre con `npm run e2e` (e2e/run.mjs), que arranca la app. Fuera de CI a propósito: no gasta minutos. */
export default defineConfig({
  testDir: ".",
  outputDir: ".salida/resultados",
  // Cada archivo crea su propia cuenta: van en paralelo sin estorbarse.
  workers: 4,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: true,
  reporter: [["list"]],
  projects: process.env.E2E_MOVIL ? phones : undefined,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.E2E_URL,
    locale: "es-PE",
    timezoneId: "America/Lima",
    // Sin desplazamiento suave: un clic dado mientras la página aún se mueve cae fuera del botón y se pierde.
    contextOptions: { reducedMotion: "reduce" },
    actionTimeout: 10_000,
    screenshot: "only-on-failure",
    launchOptions: { args: ["--no-proxy-server"] },
  },
});
