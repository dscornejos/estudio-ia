import { addWorkedItems, db, expect, main, newCourse, test } from "./support";

test("simulacro: el reloj no se reinicia al salir y volver, y se puede entregar fuera de plazo", async ({ page, ana }) => {
  const course = await newCourse(ana);
  await page.goto(`/estudio/${course.id}/progreso`);
  await page.getByRole("navigation", { name: "Secciones del curso" }).getByRole("link", { name: "Simulacros" }).click();
  await main(page).getByRole("button", { name: "Mezcla de todo" }).click();
  await main(page).getByRole("button", { name: "Empezar" }).click();
  await main(page).getByRole("radio").first().check();
  const seconds = async () => {
    const [m, s] = (await main(page).locator("form").getByText(/^\d+:\d\d$/).first().innerText()).split(":").map(Number);
    return m * 60 + s;
  };
  const before = await seconds();
  await page.goBack();
  await page.waitForTimeout(3000);
  await page.goForward();
  await expect(main(page).getByRole("radio").first()).toBeChecked();
  await expect.poll(seconds).toBeLessThanOrEqual(before - 3);

  await db.from("mock_attempts").update({ started_at: new Date(Date.now() - 3 * 3_600_000).toISOString() }).eq("owner_id", ana.id);
  await page.goto(`/estudio/${course.id}/simulacro`);
  await main(page).getByRole("button", { name: "Entregar lo que respondí" }).click();
  await expect(main(page).getByText(/fuera de (tiempo|plazo)|Se acabó el tiempo/i).first()).toBeVisible();
  await page.goto(`/estudio/${course.id}/progreso`);
  await expect(main(page).getByRole("region", { name: "Últimos simulacros" })).toContainText("Mezcla de lo practicado");
});

test("ejercicios: responder uno, fallar y verlo en el cuaderno de errores", async ({ page, ana }) => {
  const course = await newCourse(ana);
  await page.goto(`/estudio/${course.id}/ejercicios?tema=${course.topics[0].id}`);
  await main(page).getByRole("button", { name: /Nada de lo anterior/ }).first().click();
  await expect.poll(async () => (await db.from("practice_answers").select("score").eq("owner_id", ana.id)).data).toMatchObject([{ score: 0 }]);
  await page.reload();
  await expect(main(page).getByText("Mis errores (1)")).toBeVisible();
});

test("técnicas: caso por etapas y ejemplos que se borran, de principio a fin", async ({ page, ana }) => {
  const course = await newCourse(ana);
  await addWorkedItems(ana, course);
  const sessions = async () => (await db.from("technique_sessions").select("technique").eq("owner_id", ana.id)).data?.map((x) => x.technique).sort();

  await page.goto(`/estudio/${course.id}/tecnicas/caso-por-etapas`);
  await main(page).getByRole("button", { name: "Empezar un caso" }).click();
  await main(page).getByPlaceholder("Una hipótesis").fill("hemorragia");
  const more = main(page).getByRole("button", { name: /^(Ver más datos|Ver la pregunta|Seguir sin)/ });
  const options = main(page).getByLabel("Opciones");
  for (let i = 0; i < 6 && !(await options.isVisible()); i++) await more.click();
  await options.getByRole("button", { name: /caída de la precarga/ }).click();
  await expect.poll(sessions).toEqual(["caso-por-etapas"]);

  await page.goto(`/estudio/${course.id}/tecnicas/ejemplos-guiados`);
  await main(page).getByRole("button", { name: "Empezar", exact: true }).click();
  const step = main(page).getByRole("button", { name: /^(Ver el paso|Me salió|Siguiente problema|Ver resultado)$/ });
  const end = main(page).getByText("Otra serie");
  for (let i = 0; i < 40 && !(await end.isVisible()); i++) await step.first().click();
  await expect(end).toBeVisible();
  await expect.poll(sessions).toEqual(["caso-por-etapas", "ejemplos-guiados"]);
});
