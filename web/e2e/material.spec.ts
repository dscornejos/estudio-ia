import type { Browser } from "@playwright/test";
import { expect, main, PAGES, review, test } from "./support";

/** El material de prueba como PDF de verdad, una página por tema. */
async function pdf(browser: Browser): Promise<Buffer> {
  const page = await browser.newPage();
  await page.setContent(PAGES.map(([title, ...lines]) => `<section style="break-after:page;font:14pt serif"><h2>${title}</h2>${lines.map((l) => `<p>${l}</p>`).join("")}</section>`).join(""));
  const file = await page.pdf({ format: "A4" });
  await page.close();
  return file;
}

test("subir un PDF, generar, subrayar, preguntar al tutor y borrar el archivo", async ({ page, ana, browser }) => {
  test.setTimeout(150_000);
  expect(ana.id).toBeTruthy();
  await main(page).getByRole("textbox").first().fill("Fisiología");
  await main(page).getByRole("button", { name: /Crear/ }).click();
  await page.waitForURL(/\/estudio\/[0-9a-f-]{36}/);
  const base = `/estudio/${page.url().match(/[0-9a-f-]{36}/)![0]}`;

  await page.goto(`${base}/material`);
  await main(page).locator("input[type=file]").setInputFiles({ name: "Apuntes.pdf", mimeType: "application/pdf", buffer: await pdf(browser) });
  await main(page).getByRole("button", { name: "Subir material" }).click();
  await expect(main(page).getByText("Listo", { exact: true })).toBeVisible({ timeout: 30_000 });

  // Plan y tarjetas con la IA de mentira.
  await page.goto(`${base}/plan`);
  const generate = main(page).getByRole("button", { name: /Generar|Crear|Analizar/ }).first();
  await generate.click();
  await expect(main(page).getByText("Recuerdo activo + repetición espaciada + casos clínicos").first()).toBeVisible({ timeout: 30_000 });
  await page.goto(`${base}/flashcards`);
  await main(page).getByRole("button", { name: /^(Generar|Crear)/ }).first().click();
  await expect(main(page).getByRole("button", { name: /Mostrar respuesta/ })).toBeVisible({ timeout: 40_000 });
  await main(page).getByRole("button", { name: /Mostrar respuesta/ }).click();
  await expect(main(page).getByText(/Apuntes\.pdf, página \d/)).toBeVisible();
  await main(page).getByRole("button", { name: /^Bien/ }).click();
  await review(page, 1);

  // Subrayar en el lector y guardar una tarjeta: hereda el tema de la página.
  await page.goto(`${base}/material`);
  await main(page).getByRole("link", { name: /Apuntes\.pdf|Leer|Ver texto/ }).first().click();
  await page.waitForURL(/archivos/);
  const text = main(page).locator("article");
  await expect(text).toContainText("sístole ventricular");
  // Tres clics seleccionan el párrafo, como lo haría la persona.
  await text.getByText(/sístole ventricular/).first().click({ clickCount: 3, position: { x: 60, y: 60 } });
  await page.getByRole("group", { name: "Subrayar el fragmento elegido" }).getByRole("button", { name: "Importante" }).click();
  const panel = page.getByRole("region", { name: "Subrayado" });
  await panel.getByRole("button", { name: "Crear flashcard" }).click();
  for (const box of await panel.getByRole("textbox").all()) if (!(await box.inputValue())) await box.fill("¿Con qué empieza la sístole?");
  await panel.getByRole("button", { name: "Guardar flashcard" }).click();
  await expect(panel.getByRole("button", { name: "Guardar flashcard" })).toHaveCount(0);
  await page.goto(`${base}/flashcards/mazo`);
  await expect(main(page).getByRole("listitem").filter({ hasText: "¿Con qué empieza la sístole?" })).toContainText("Ciclo cardíaco");

  // El tutor contesta con la página, y dice cuándo algo no está.
  await page.goto(`${base}/tutor`);
  const box = main(page).getByRole("textbox").first();
  await box.fill("¿De qué depende la precarga?");
  await box.press("Enter");
  await expect(main(page).getByText(/retorno venoso/).first()).toBeVisible({ timeout: 20_000 });
  await expect(main(page).getByText(/Apuntes\.pdf/).first()).toBeVisible();
  await box.fill("¿Cuál es la capital de Francia?");
  await box.press("Enter");
  await expect(main(page).getByText(/No aparece en tu material/)).toBeVisible({ timeout: 20_000 });

  // Al borrar el archivo, el lector ya no lo abre y las tarjetas siguen.
  await page.goto(`${base}/material`);
  await main(page).getByRole("listitem").filter({ hasText: "Apuntes.pdf" }).getByRole("button", { name: /^(Borrar|Eliminar)/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Borrar/ }).click();
  await expect(main(page).getByRole("listitem").filter({ hasText: "Apuntes.pdf" })).toHaveCount(0);
  await page.goto(`${base}/flashcards/mazo`);
  await expect(main(page).getByText("¿Con qué empieza la sístole?")).toBeVisible();
});
