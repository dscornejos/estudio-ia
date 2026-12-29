import { defineConfig, devices } from "@playwright/test";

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
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.E2E_URL,
    locale: "es-PE",
    timezoneId: "America/Lima",
    actionTimeout: 10_000,
    screenshot: "only-on-failure",
    launchOptions: { args: ["--no-proxy-server"] },
  },
});
