import { db, expect, main, newCourse, review, test } from "./support";

test("un mazo enorme entra al ritmo de la meta y todas las pantallas dicen lo mismo", async ({ page, ana }) => {
  await newCourse(ana); // otro curso, con 9 tarjetas: la meta es de la cuenta
  await page.goto("/estudio");
  await page.getByText("Crear otro curso").click();
  await main(page).getByLabel("Nombre del curso").fill("Huesos");
  await main(page).getByRole("button", { name: /^Crear/ }).last().click();
  await page.waitForURL(/\/estudio\/[0-9a-f-]{36}/);
  const id = page.url().match(/[0-9a-f-]{36}/)![0];

  await page.goto(`/estudio/${id}/flashcards/importar`);
  await page.getByText("O pega el texto").click();
  await main(page).getByRole("textbox").fill(Array.from({ length: 1150 }, (_, i) => `¿Hueso número ${i + 1}?\tRespuesta ${i + 1}: un hueso largo`).join("\n"));
  await page.getByRole("button", { name: "Revisar texto" }).click();
  await page.getByRole("button", { name: /^Importar \d/ }).click();
  await expect(page.getByText(/^Listo:/)).toBeVisible({ timeout: 30_000 });

  const says = async (n: number, waiting: number) => {
    await page.goto("/estudio");
    const book = main(page).getByRole("listitem").filter({ hasText: "Huesos" });
    await expect(book).toContainText(n > 0 ? `${n} tarjetas para hoy` : "Nada pendiente hoy");
    await page.goto(`/estudio/${id}/progreso`);
    await expect(main(page)).toContainText(n > 0 ? `Hoy te toca repasar ${n}.` : "Hoy no tienes repasos pendientes.");
    await expect(main(page)).toContainText(`Quedan ${waiting} nuevas`);
    await page.goto(`/estudio/${id}/flashcards`);
    // Con la meta cumplida ofrece otra tanda, y lo dice.
    await expect(main(page).getByText(`1/${n || 30}`)).toBeVisible();
    await expect(main(page).getByText("Ya terminaste lo de hoy.")).toHaveCount(n > 0 ? 0 : 1);
  };
  // Irse justo después de calificar deja la última respuesta en camino: se espera a que llegue.
  const saved = (n: number) => expect.poll(async () => (await db.from("reviews").select("id", { count: "exact", head: true }).eq("owner_id", ana.id)).count).toBe(n);
  await says(30, 1120);
  await review(page, 12);
  await expect(main(page).getByText("13/30")).toBeVisible();
  await saved(12);
  await says(18, 1120);
  await review(page, 18);
  await expect(main(page).getByText("¡Repaso de hoy terminado!")).toBeVisible();
  await saved(30);
  await says(0, 1120);
});
