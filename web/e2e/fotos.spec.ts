import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser, Page } from "@playwright/test";
import { expect, main, newCourse, PAGES, test, type Account } from "./support";

/** Foto de una hoja con ese contenido. */
async function photo(browser: Browser, html: string): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1300 } });
  await page.setContent(`<body style="margin:60px;font:30px/1.6 serif">${html}</body>`);
  const jpeg = await page.screenshot({ type: "jpeg", quality: 85 });
  await page.close();
  return jpeg;
}
const sheet = ([title, ...lines]: string[]) => `<h2>${title}</h2>${lines.map((l) => `<p>${l}</p>`).join("")}`;
/** Garabatos que el lector local no entiende, como una letra muy cerrada. */
const SCRIBBLE = `<svg width="880" height="1100" fill="none" stroke="#223" stroke-width="4">${Array.from({ length: 12 }, (_, r) => `<path d="M20 ${60 + r * 85} ${Array.from({ length: 40 }, (_, i) => `q ${8 + ((i * 7 + r * 5) % 9)} ${((i * 13 + r * 11) % 60) - 30} 20 ${((i * 17 + r) % 21) - 10}`).join(" ")}"/>`).join("")}</svg>`;

async function openForm(page: Page, ana: Account): Promise<string> {
  const course = await newCourse(ana);
  await page.goto(`/estudio/${course.id}/material`);
  await main(page).getByRole("button", { name: /Subir|Agregar/ }).first().click();
  return course.id;
}
const row = (page: Page, name: string) => main(page).getByRole("listitem").filter({ hasText: name });

test("fotos del cuaderno, una de iPhone, en un solo documento que se lee sin IA", async ({ page, ana, browser }) => {
  test.setTimeout(120_000);
  await openForm(page, ana);
  await main(page).locator("#file").setInputFiles([
    { name: "IMG_2.jpg", mimeType: "image/jpeg", buffer: await photo(browser, sheet(PAGES[1])) },
    { name: "IMG_3.HEIC", mimeType: "", buffer: readFileSync(join(__dirname, "archivos/cuaderno.heic")) },
  ]);
  await expect(main(page).getByRole("img", { name: /^Página/ })).toHaveCount(2, { timeout: 30_000 });
  await main(page).getByRole("button", { name: "Mover antes la página 2" }).click();
  await expect(main(page).getByRole("img", { name: "Página 1: IMG_3.HEIC" })).toBeVisible();
  await main(page).getByLabel(/Nombre del documento/).fill("Cuaderno");
  await main(page).getByRole("button", { name: "Subir material" }).click();
  await expect(main(page).getByText("«Cuaderno.pdf» se subió.")).toBeVisible({ timeout: 20_000 });
  await expect(row(page, "Cuaderno.pdf")).toContainText("Listo", { timeout: 30_000 });
  await expect(row(page, "Cuaderno.pdf")).not.toContainText(/Leyendo|No pudimos/, { timeout: 60_000 });
  await row(page, "Cuaderno.pdf").getByRole("link").first().click();
  await expect(main(page).locator("article")).toContainText("entrada rápida de sodio");
});

test("lo que no se entiende se pide con IA", async ({ page, ana, browser }) => {
  test.setTimeout(120_000);
  await openForm(page, ana);
  await main(page).locator("#file").setInputFiles({ name: "letra.jpg", mimeType: "image/jpeg", buffer: await photo(browser, SCRIBBLE) });
  await expect(main(page).getByRole("img", { name: /^Página 1/ })).toBeVisible();
  await main(page).getByRole("button", { name: "Subir material" }).click();
  await expect(row(page, "letra.pdf")).toContainText("No pudimos leer 1 página", { timeout: 60_000 });
  await row(page, "letra.pdf").getByRole("button", { name: /Leer con IA/ }).click();
  await expect(row(page, "letra.pdf").getByRole("button", { name: /Leer con IA/ })).toHaveCount(0);
  await expect(row(page, "letra.pdf")).not.toContainText(/Leyendo|No pudimos/, { timeout: 40_000 });
  await row(page, "letra.pdf").getByRole("link").first().click();
  await expect(main(page).locator("article")).toContainText("adenosina bloquea");
});

test("pegar texto, y qué hacer con un Word antiguo o uno con contraseña", async ({ page, ana }) => {
  test.setTimeout(90_000);
  await openForm(page, ana);
  await main(page).locator("#file").setInputFiles([
    { name: "viejo.doc", mimeType: "application/msword", buffer: Buffer.from("x") },
    { name: "roto.docx", mimeType: "", buffer: Buffer.from("PK\u0003\u0004 a medias") },
  ]);
  await expect(main(page).locator("#file-error")).toContainText("guárdalo como PDF o Word (.docx)");
  await main(page).getByRole("button", { name: "Pegar texto" }).click();
  await main(page).getByLabel("Pega tu texto").fill("Nefrona\nLa nefrona es la unidad funcional del riñón.");
  await main(page).getByRole("button", { name: "Subir material" }).click();
  await expect(main(page).getByText("Se subieron 2 archivos.")).toBeVisible({ timeout: 20_000 });
  await expect(row(page, "Nefrona.txt")).toContainText("Listo", { timeout: 30_000 });
  await expect(row(page, "roto.docx")).toContainText("llegó incompleto", { timeout: 30_000 });
});
