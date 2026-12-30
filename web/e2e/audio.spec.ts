import type { Page } from "@playwright/test";
import { expect, main, newCourse, test } from "./support";

/** El navegador de pruebas no tiene voces: se cambia la síntesis por una que anota lo que diría. */
async function fakeVoice(page: Page) {
  await page.addInitScript(() => {
    const said: string[] = [];
    let current: ReturnType<typeof setTimeout> | undefined;
    Object.assign(window, { said });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices: () => [{ lang: "es-MX", localService: true, voiceURI: "prueba", name: "Prueba" }],
        speak(u: { text: string; onend?: () => void }) {
          said.push(u.text);
          current = setTimeout(() => u.onend?.(), 100);
        },
        cancel: () => clearTimeout(current),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: class { constructor(public text: string) {} } });
  });
}
const said = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said.length);

test("escuchar las tarjetas, con modo bolsillo", async ({ page, ana }) => {
  const course = await newCourse(ana);
  await fakeVoice(page);
  await page.goto(`/estudio/${course.id}/flashcards`);
  await main(page).getByRole("link", { name: "Escuchar" }).click();
  await main(page).getByRole("button", { name: "Escuchar" }).click();
  await expect.poll(() => said(page)).toBeGreaterThan(0);

  await main(page).getByRole("button", { name: "Modo bolsillo" }).click();
  const pocket = page.getByRole("dialog", { name: "Modo bolsillo" });
  await expect(pocket).toContainText("sonando");
  // Un roce no saca del modo bolsillo; mantener pulsado, sí.
  const out = pocket.getByRole("button", { name: /Mantén pulsado/ });
  await out.click({ delay: 100 });
  await page.waitForTimeout(1500);
  await expect(pocket).toBeVisible();
  await out.click({ delay: 1600 });
  await expect(pocket).toBeHidden();
  await main(page).getByRole("button", { name: "Modo bolsillo" }).click();
  await page.keyboard.press("Escape");
  await expect(pocket).toBeHidden();

  await main(page).getByRole("button", { name: "Terminar" }).first().click();
  const before = await said(page);
  await main(page).getByRole("button", { name: "Escuchar otra vez" }).click();
  await expect.poll(() => said(page)).toBeGreaterThan(before);
});

test("al acabar en el bolsillo, la pantalla sigue tapada", async ({ page, ana }) => {
  const course = await newCourse(ana);
  await fakeVoice(page);
  await page.goto(`/estudio/${course.id}/tecnicas/audio`);
  await main(page).getByRole("button", { name: "Escuchar" }).click();
  for (let i = 1; i < 9; i++) await main(page).getByRole("button", { name: "Siguiente" }).click();
  await main(page).getByRole("button", { name: "Modo bolsillo" }).click();
  await expect(page.getByRole("dialog", { name: "Modo bolsillo" })).toContainText("Terminó el repaso", { timeout: 20_000 });
});

test("en iPhone, al bloquear la pantalla se pausa y se puede seguir", async ({ ana, browser, browserName }) => {
  test.skip(browserName === "webkit", "Basta con Chromium haciéndose pasar por iPhone");
  const course = await newCourse(ana);
  const context = await browser.newContext({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", viewport: { width: 390, height: 844 }, hasTouch: true, locale: "es-PE" });
  const page = await context.newPage();
  await fakeVoice(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(ana.email);
  await page.getByLabel("Contraseña").fill(ana.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/estudio/);
  await page.goto(`/estudio/${course.id}/tecnicas/audio`);
  await main(page).getByRole("button", { name: "Escuchar" }).click();
  await expect(main(page).getByRole("button", { name: "Pausa" })).toBeVisible();
  const visibility = (state: string) => page.evaluate((s) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
  await visibility("hidden");
  await visibility("visible");
  await expect(main(page).getByText(/Se pausó porque la pantalla se bloqueó/)).toBeVisible();
  const before = await said(page);
  await main(page).getByRole("button", { name: "Seguir" }).click();
  await expect.poll(() => said(page)).toBeGreaterThan(before);
  await context.close();
});

test("escuchar sin internet las tarjetas guardadas", async ({ page, ana, context, browserName }) => {
  test.skip(browserName === "webkit", "Playwright no simula la falta de red en WebKit");
  const course = await newCourse(ana);
  await fakeVoice(page);
  await page.goto(`/estudio/${course.id}/flashcards`);
  await main(page).getByRole("switch", { name: /sin conexión/ }).click();
  await expect(main(page).getByText(/9 tarjetas guardadas/)).toBeVisible();
  await context.setOffline(true);
  await page.goto("/estudio");
  await page.getByRole("button", { name: "Escuchar Fisiología" }).click();
  await main(page).getByRole("button", { name: "Escuchar" }).click();
  await expect.poll(() => said(page)).toBeGreaterThan(0);
  await main(page).getByRole("button", { name: "Terminar" }).first().click();
  await expect(main(page).getByText(/El audio no cambia tu calendario/)).toBeVisible();
  await context.setOffline(false);
});
