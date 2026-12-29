import { db, expect, main, newAccount, newCourse, review, signIn, test } from "./support";

// El «sin internet» de Playwright no funciona en su WebKit con un service worker («internal error»).
test.skip(({ browserName }) => browserName === "webkit", "Playwright no simula la falta de red en WebKit");

test("repasar sin internet y que las respuestas lleguen solas al volver", async ({ page, ana, context }) => {
  const course = await newCourse(ana);
  await db.from("study_preferences").upsert({ owner_id: ana.id, daily_cards: 5 });
  await page.goto(`/estudio/${course.id}/flashcards`);
  await main(page).getByRole("switch", { name: /sin conexión/ }).click();
  await expect(main(page).getByText(/9 tarjetas guardadas/)).toBeVisible();

  await context.setOffline(true);
  await page.goto("/estudio");
  await expect(page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();
  // La misma cuenta que la portada: la meta es de 5, aunque haya 9 guardadas.
  await expect(main(page).getByRole("listitem")).toContainText("5 nuevas");
  await page.getByRole("button", { name: "Repasar Fisiología" }).click();
  await review(page, 5);
  await expect(main(page).getByText("¡Repaso de hoy terminado!")).toBeVisible();
  await page.getByRole("button", { name: "Volver a mis cursos" }).click();
  await expect(main(page).getByText("5 respuestas guardadas, por enviar.")).toBeVisible();
  await expect(main(page).getByText(/Nada pendiente hoy. Quedan 4 nuevas/)).toBeVisible();
  const saved = async () => (await db.from("reviews").select("id", { count: "exact", head: true }).eq("owner_id", ana.id)).count;
  expect(await saved()).toBe(0);

  await context.setOffline(false);
  await expect.poll(saved).toBe(5);
  await page.goto("/estudio");
  await expect(main(page).getByRole("listitem").filter({ hasText: "Fisiología" })).toContainText("Nada pendiente hoy");
});

test("al entrar otra cuenta se borran las tarjetas guardadas", async ({ page, ana, context }) => {
  const course = await newCourse(ana);
  await page.goto(`/estudio/${course.id}/flashcards`);
  await main(page).getByRole("switch", { name: /sin conexión/ }).click();
  await expect(main(page).getByText(/9 tarjetas guardadas/)).toBeVisible();
  const beto = await newAccount("Beto");
  await context.clearCookies();
  await signIn(page, beto);
  await expect(async () => {
    await context.setOffline(true);
    await page.goto("/estudio");
    await expect(main(page)).not.toContainText("Fisiología", { timeout: 1000 });
    await expect(page.getByRole("button", { name: /Probar la conexión/ })).toBeVisible({ timeout: 1000 });
  }).toPass().finally(() => context.setOffline(false));
});
