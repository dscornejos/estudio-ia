import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { devices } from "@playwright/test";
import { addWorkedItems, dateIn, db, expect, main, newCourse, signIn, test } from "./support";

const axe = readFileSync(createRequire(__filename).resolve("axe-core/axe.min.js"), "utf8");
type Axe = { run(doc: Document, options: object): Promise<{ violations: { id: string; nodes: { target: unknown }[] }[] }> };

const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["Pixel 7"];
for (const [name, options] of [["computadora, claro", { colorScheme: "light" }], ["celular, oscuro", { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, colorScheme: "dark" }]] as const) {
  test(`sin faltas de accesibilidad ni desborde: ${name}`, async ({ ana, browser }) => {
    test.setTimeout(150_000);
    const course = await newCourse(ana);
    await addWorkedItems(ana, course);
    await db.from("courses").update({ exam_date: dateIn(9) }).eq("id", course.id);
    const context = await browser.newContext({ ...options, locale: "es-PE" });
    const page = await context.newPage();
    await signIn(page, ana);
    const found: string[] = [];
    const sections = ["material", "plan", "flashcards", "flashcards/mazo", "flashcards/importar", "ejercicios", "tecnicas", "tecnicas/recuerdo-libre", "tecnicas/imagenes", "tecnicas/mapa", "simulacro", "tutor", "progreso", "perfil", "subrayados", `archivos/${course.uploadId}`];
    for (const url of ["/estudio", "/cuenta", "/sin-conexion", ...sections.map((s) => `/estudio/${course.id}/${s}`)]) {
      await page.goto(url);
      await expect(main(page).getByRole("heading").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.evaluate(axe);
      const bad = await page.evaluate(async () => (await (window as unknown as { axe: Axe }).axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations.map((v) => `${v.id} en ${v.nodes.map((n) => n.target).join(", ")}`));
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      found.push(...bad.map((b) => `${url}: ${b}`), ...(wide > 0 ? [`${url}: se desborda ${wide}px`] : []));
    }
    expect(found).toEqual([]);
    await context.close();
  });
}
